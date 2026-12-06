export function pause(milliseconds, signal) {
  if (signal?.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, milliseconds);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal?.addEventListener("abort", abort, { once: true });
  });
}

export function createFixture(node, recover, copy) {
  const preview = node.querySelector(".fixture-preview");
  const sample = node.querySelector(".sample");
  const status = node.querySelector(".fixture-status");
  const beginButton = node.querySelector(".begin");
  const interruptButton = node.querySelector(".interrupt");
  const resetButton = node.querySelector(".reset");
  let analysis;
  let locked = false;
  let mode = "idle";

  function buttons() {
    beginButton.disabled = locked || mode !== "idle";
    interruptButton.disabled = locked || !analysis || analysis.signal.aborted;
    resetButton.disabled = locked;
  }
  function paint(next) {
    mode = next;
    preview.setAttribute("aria-busy", String(next !== "idle"));
    sample.disabled = next !== "idle";
    status.dataset.state = next;
    status.textContent = copy(next === "idle" ? "ready" : "analyzing");
    buttons();
  }
  function reset() {
    const prior = analysis;
    analysis = undefined;
    prior?.abort();
    paint("idle");
  }
  async function begin(duration) {
    if (mode !== "idle") return;
    const operation = new AbortController();
    analysis = operation;
    paint("busy");
    try {
      await pause(duration, operation.signal);
      if (analysis === operation) paint("idle");
    } catch (error) {
      if (!operation.signal.aborted) throw error;
      if (analysis === operation) paint(recover ? "idle" : "stalled");
    } finally {
      if (analysis === operation) {
        analysis = undefined;
        buttons();
      }
    }
  }
  function interrupt() {
    analysis?.abort();
    buttons();
  }
  beginButton.addEventListener("click", () => void begin(4200));
  interruptButton.addEventListener("click", interrupt);
  resetButton.addEventListener("click", reset);
  return {
    node,
    reset,
    begin,
    interrupt,
    localize() {
      paint(mode);
    },
    lock(value) {
      locked = value;
      buttons();
    },
  };
}

export function observeFixture(node, readyLabel) {
  const preview = node.querySelector(".fixture-preview");
  const sample = preview.querySelector(".sample");
  const status = preview.querySelector(".fixture-status");
  return {
    busyCleared: preview.getAttribute("aria-busy") === "false",
    inputEnabled: !sample.matches(":disabled"),
    readyVisible:
      !status.hidden && status.getClientRects().length > 0 && status.textContent === readyLabel,
  };
}
