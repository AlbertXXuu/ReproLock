import assert from "node:assert/strict";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { OwnedProcess, restrictedChildEnvironment } from "../../src/demo/process.ts";

test("restricted child environments exclude Git identity overrides", () => {
  const values = {
    GIT_DIR: "wrong-git-directory",
    GIT_WORK_TREE: "wrong-worktree",
    GIT_CONFIG_COUNT: "1",
  };
  Object.assign(process.env, values);
  try {
    const child = restrictedChildEnvironment();
    for (const key of Object.keys(values)) assert.equal(child[key], undefined);
  } finally {
    for (const key of Object.keys(values)) delete process.env[key];
  }
});

test("owned processes receive the restricted environment by default", {
  // The fixture waits for readiness, then stops two owned processes in sequence.
  timeout: 75_000,
}, async () => {
  const key = "REPROLOCK_TEST_PARENT_SECRET";
  process.env[key] = "must-not-cross-boundary";
  const restricted = new OwnedProcess(
    process.execPath,
    ["-e", `process.stdout.write(process.env.${key} ?? 'hidden');setInterval(()=>{},1000)`],
    process.cwd(),
    { REPROLOCK_EXPLICIT_VALUE: "allowed" },
  );
  const explicit = new OwnedProcess(
    process.execPath,
    [
      "-e",
      "process.stdout.write(process.env.REPROLOCK_EXPLICIT_VALUE ?? 'missing');setInterval(()=>{},1000)",
    ],
    process.cwd(),
    { REPROLOCK_EXPLICIT_VALUE: "allowed" },
  );
  try {
    const readyBy = Date.now() + 10_000;
    while (
      (!restricted.output.includes("hidden") || !explicit.output.includes("allowed")) &&
      Date.now() < readyBy
    )
      await delay(25);
    assert.equal(restricted.output, "hidden");
    assert.equal(explicit.output, "allowed");
  } finally {
    delete process.env[key];
    await restricted.stop();
    await explicit.stop();
  }
});

test("owned process tree is observed and terminated without touching an unrelated process", {
  // Readiness, observation and both cleanup budgets are independent on Windows.
  timeout: 75_000,
}, async () => {
  const unrelated = new OwnedProcess(
    process.execPath,
    ["-e", "setInterval(()=>{},1000)"],
    process.cwd(),
  );
  const owned = new OwnedProcess(
    process.execPath,
    [
      "-e",
      "const {spawn}=require('node:child_process');spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});process.stdout.write('child-ready');setInterval(()=>{},1000)",
    ],
    process.cwd(),
  );
  let verified = false;
  try {
    const readyBy = Date.now() + 10_000;
    while (!owned.output.includes("child-ready") && Date.now() < readyBy && !owned.exited)
      await delay(25);
    assert.match(owned.output, /child-ready/u);
    await owned.observe();
    const cleanup = await owned.stop();
    verified = cleanup.verified;
    assert.ok(cleanup.observed >= 2);
    assert.equal(cleanup.survivors, 0);
    assert.equal(cleanup.verified, true);
    assert.ok(unrelated.child.pid);
    assert.doesNotThrow(() => process.kill(unrelated.child.pid as number, 0));
  } finally {
    if (!verified) await owned.stop();
    await unrelated.stop();
  }
});

test("inventory failure does not skip termination of the owned child", {
  timeout: 30_000,
}, async () => {
  const owned = new OwnedProcess(
    process.execPath,
    ["-e", "setInterval(()=>{},1000)"],
    process.cwd(),
  );
  owned.observe = async () => {
    throw new Error("inventory unavailable");
  };
  const cleanup = await owned.stop();
  assert.equal(owned.exited, true);
  assert.equal(cleanup.verified, false);
});

test("observed Node startup records a short-lived process before it executes", {
  timeout: 45_000,
}, async () => {
  const owned = new OwnedProcess(
    process.execPath,
    ["-e", "process.stdout.write(process.execArgv[0] === '-e' ? 'started' : 'preload leaked')"],
    process.cwd(),
    {},
    false,
    "observed-node",
  );
  try {
    await owned.startObserved();
    assert.equal(await owned.closed, 0);
    assert.equal(owned.output, "started");
  } finally {
    const cleanup = await owned.stop();
    assert.equal(cleanup.verified, true);
  }
});

test("Windows cleanup stays unverified for a live unobserved child of an exited root", {
  skip: process.platform !== "win32",
  timeout: 65_000,
}, async () => {
  const directory = await mkdtemp(join(tmpdir(), "reprolock-orphan-child-"));
  const stopFile = join(directory, "stop");
  const childScript = `
    const { existsSync } = require("node:fs");
    setTimeout(() => process.exit(), 55_000).unref();
    setInterval(() => { if (existsSync(process.argv[1])) process.exit(); }, 50);
  `;
  const rootScript = `
    const { spawn } = require("node:child_process");
    const child = spawn(process.execPath, ["-e", ${JSON.stringify(childScript)}, process.argv[1]],
      { windowsHide: true, detached: true, stdio: "ignore" });
    child.unref();
    process.stdout.write(String(child.pid));
  `;
  const owned = new OwnedProcess(
    process.execPath,
    ["-e", rootScript, stopFile],
    directory,
    {},
    false,
    "observed-node",
  );
  let childPid: number | undefined;
  const childAlive = () => {
    if (!childPid) return false;
    try {
      process.kill(childPid, 0);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
      return false;
    }
  };
  try {
    await owned.startObserved();
    assert.equal(await owned.closed, 0);
    childPid = Number(owned.output);
    assert.ok(Number.isInteger(childPid) && childPid > 0 && childAlive());
    // Force the missed-inventory case even if a periodic snapshot caught the child.
    owned.identities.delete(childPid);
    const cleanup = await owned.stop();
    assert.equal(cleanup.verified, false);
    assert.equal(cleanup.survivors, -1);
    assert.equal(childAlive(), true);
  } finally {
    await writeFile(stopFile, "");
    if (!owned.exited) await owned.stop();
    const stoppedBy = Date.now() + 4_000;
    while (childAlive() && Date.now() < stoppedBy) await delay(50);
    assert.equal(childAlive(), false);
    await unlink(stopFile);
    await rmdir(directory);
  }
});
