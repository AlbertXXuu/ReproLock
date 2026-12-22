import { type ChildProcess, execFile, spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

const execute = promisify(execFile);
type ProcessIdentity = { pid: number; parent: number; started: string };
// Windows starts PowerShell and CIM for each snapshot.
const snapshotTimeout = process.platform === "win32" ? 6_000 : 3_000;
const observedNodePreload = `--import=data:text/javascript,${encodeURIComponent(`
  // This launch argument is only for the runner, not any forked Node workers.
  process.execArgv.shift();
  let released = false;
  for await (const chunk of process.stdin) {
    released = chunk[0] === 1;
    break;
  }
  if (!released) process.exit(1);
`)}`;

/** Windows environment names are case insensitive, including in nested package-manager shells. */
export function childEnvironment(extra: NodeJS.ProcessEnv = {}, inherit = true): NodeJS.ProcessEnv {
  const entries = Object.entries({ ...(inherit ? process.env : {}), ...extra });
  return Object.fromEntries(
    entries.map(([key, value]) => [process.platform === "win32" ? key.toUpperCase() : key, value]),
  );
}

/** Pass only runtime plumbing plus explicitly reviewed variables to owned executable code. */
export function restrictedChildEnvironment(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const host = Object.fromEntries(
    Object.entries(process.env).filter(([key]) =>
      /^(?:PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|PLAYWRIGHT_BROWSERS_PATH)$/iu.test(
        key,
      ),
    ),
  );
  return childEnvironment({ ...host, ...extra }, false);
}

async function snapshot(timeout = snapshotTimeout): Promise<ProcessIdentity[]> {
  const windows = process.platform === "win32";
  const { stdout } = await execute(
    windows ? "powershell.exe" : "ps",
    windows
      ? [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          'Get-CimInstance Win32_Process | ForEach-Object { "{0} {1} {2}" -f $_.ProcessId,$_.ParentProcessId,$_.CreationDate.ToUniversalTime().Ticks }',
        ]
      : ["-eo", "pid=,ppid=,stat=,lstart="],
    { timeout, windowsHide: true, maxBuffer: 2_097_152, env: childEnvironment() },
  );
  return stdout
    .trim()
    .split(/\r?\n/u)
    .flatMap((line) => {
      const parts = line.trim().split(/\s+/u);
      if (!windows && parts[2]?.startsWith("Z")) return [];
      const pid = Number(parts[0]);
      const parent = Number(parts[1]);
      return Number.isInteger(pid) && pid > 0 && Number.isInteger(parent)
        ? [{ pid, parent, started: parts.slice(windows ? 2 : 3).join(" ") }]
        : [];
    });
}

export type Cleanup = { observed: number; survivors: number; verified: boolean };

/** Own one trusted command and its observed descendants; never terminate a process by port. */
export class OwnedProcess {
  readonly child: ChildProcess;
  readonly closed: Promise<number>;
  readonly identities = new Map<number, ProcessIdentity>();
  output = "";
  exited = false;
  outputExceeded = false;
  private observing: Promise<void> | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    command: string,
    args: string[],
    cwd: string,
    extra: NodeJS.ProcessEnv = {},
    inherit = false,
    startMode: "immediate" | "observed-node" = "immediate",
  ) {
    const observeBeforeStart = startMode === "observed-node";
    if (observeBeforeStart && command !== process.execPath)
      throw new Error("Observed startup requires the current Node executable");
    this.child = spawn(command, observeBeforeStart ? [observedNodePreload, ...args] : args, {
      cwd,
      env: inherit ? childEnvironment(extra, true) : restrictedChildEnvironment(extra),
      shell: false,
      windowsHide: true,
      detached: process.platform !== "win32",
      stdio: [observeBeforeStart ? "pipe" : "ignore", "pipe", "pipe"],
    });
    // Startup failure is reported through the child's exit and output.
    this.child.stdin?.on("error", () => {});
    this.closed = new Promise((accept) => {
      this.child.once("error", () => {
        this.exited = true;
        if (this.timer) clearInterval(this.timer);
        accept(1);
      });
      this.child.once("close", (code) => {
        this.exited = true;
        if (this.timer) clearInterval(this.timer);
        accept(code ?? 1);
      });
    });
    for (const stream of [this.child.stdout, this.child.stderr]) {
      stream?.setEncoding("utf8");
      stream?.on("data", (chunk: string) => {
        if (this.output.length + chunk.length <= 1_048_576) this.output += chunk;
        else this.outputExceeded = true;
      });
    }
    this.timer = setInterval(() => {
      void this.observe().catch(() => {});
    }, 1_000);
  }

  /** Release the Node entry point after its root process identity is recorded. */
  async startObserved(signal?: AbortSignal): Promise<void> {
    const { pid, stdin } = this.child;
    if (!pid || !stdin) throw new Error("Observed Node startup is unavailable");
    signal?.throwIfAborted();
    await this.observe();
    signal?.throwIfAborted();
    if (this.exited || !this.identities.has(pid))
      throw new Error("Could not observe the Node process before startup");
    stdin.end(Buffer.from([1]));
  }

  async observe(): Promise<void> {
    if (this.observing) return this.observing;
    this.observing = (async () => {
      const rows = await snapshot();
      const root = rows.find((row) => row.pid === this.child.pid);
      if (root && !this.exited && !this.identities.has(root.pid))
        this.identities.set(root.pid, root);
      let changed = true;
      while (changed) {
        changed = false;
        for (const row of rows) {
          const parent = this.identities.get(row.parent);
          if (
            !this.identities.has(row.pid) &&
            parent &&
            rows.some((current) => current.pid === parent.pid && current.started === parent.started)
          ) {
            this.identities.set(row.pid, row);
            changed = true;
          }
        }
      }
    })().finally(() => {
      this.observing = null;
    });
    await this.observing;
  }

  async stop(): Promise<Cleanup> {
    if (this.timer) clearInterval(this.timer);
    const stopBy = Date.now() + 25_000;
    const remaining = (limit = snapshotTimeout) => {
      const ms = stopBy - Date.now();
      if (ms <= 0) throw new Error("Cleanup deadline reached");
      return Math.min(ms, limit);
    };
    // Windows retains the creating parent's PID after that parent exits. An unobserved
    // process with such a parent is ambiguous and cannot be counted as cleaned or killed.
    const hasUnobservedDescendant = (rows: ProcessIdentity[]) =>
      process.platform === "win32" &&
      rows.some(
        (row) =>
          this.identities.has(row.parent) && this.identities.get(row.pid)?.started !== row.started,
      );
    let inventoryAvailable = true;
    try {
      await this.observe();
    } catch {
      inventoryAvailable = false;
    }
    // Inventory failure must never prevent termination of the child handle we spawned.
    if (
      !this.exited &&
      this.child.pid &&
      this.child.exitCode === null &&
      this.child.signalCode === null
    ) {
      if (process.platform === "win32") {
        await execute("taskkill.exe", ["/PID", String(this.child.pid), "/T", "/F"], {
          timeout: 5_000,
          windowsHide: true,
          env: childEnvironment(),
        }).catch(() => {});
      } else {
        try {
          process.kill(-this.child.pid, "SIGKILL");
        } catch {
          this.child.kill("SIGKILL");
        }
      }
    }
    try {
      const rows = await snapshot(remaining());
      const alive = rows.filter((row) => this.identities.get(row.pid)?.started === row.started);
      // On Windows this snapshot follows root termination. A closed root and no surviving
      // observed identities already verify cleanup when the initial inventory succeeded.
      if (
        process.platform === "win32" &&
        inventoryAvailable &&
        this.exited &&
        this.identities.size > 0 &&
        alive.length === 0 &&
        !hasUnobservedDescendant(rows)
      ) {
        return { observed: this.identities.size, survivors: 0, verified: true };
      }
      if (process.platform !== "win32" && this.child.pid) {
        try {
          process.kill(-this.child.pid, "SIGKILL");
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
        }
      }
      for (const row of alive) {
        // Recheck creation identity immediately before any termination to avoid recycled PIDs.
        if (
          !(await snapshot(remaining())).some(
            (current) => current.pid === row.pid && current.started === row.started,
          )
        )
          continue;
        if (process.platform === "win32") {
          await execute("taskkill.exe", ["/PID", String(row.pid), "/T", "/F"], {
            timeout: 5_000,
            windowsHide: true,
            env: childEnvironment(),
          }).catch(() => {});
        } else {
          try {
            process.kill(row.pid, "SIGKILL");
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
          }
        }
      }
      await Promise.race([this.closed, delay(remaining(3_000))]);
      const after = await snapshot(remaining());
      if (hasUnobservedDescendant(after))
        return { observed: this.identities.size, survivors: -1, verified: false };
      const survivors = after.filter(
        (row) => this.identities.get(row.pid)?.started === row.started,
      ).length;
      return {
        observed: this.identities.size,
        survivors,
        verified: inventoryAvailable && survivors === 0 && this.exited && this.identities.size > 0,
      };
    } catch {
      // A failed inventory is unknown cleanup, never an asserted zero-survivor observation.
      await Promise.race([this.closed, delay(3_000)]);
      return { observed: this.identities.size, survivors: -1, verified: false };
    }
  }
}
