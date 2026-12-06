const caseId = "browser-interruption";
const sourceTag = "browser-demo-20261206.1";
const localeCookie = "alvenx-locale";
const get = (id) => document.getElementById(id);
const start = get("start");
const stop = get("cancel");
const repeats = get("repeats");
const progress = get("progress");
const download = get("export");
const language = get("language");
const retry = get("retry");
const home = document.querySelector("[data-alvenx-home]");
const versionTitle = (version) =>
  version === "before" ? t("Before fix", "修复前") : t("After fix", "修复后");
const readyLabel = () => t("Ready for another sample", "可以继续使用样例");
const yes = (value) => (value ? t("Yes", "是") : t("No", "否"));
const originalCopy = new WeakMap();
const zh = {
  skip: "跳到验证",
  demos: "全部演示",
  description: "检查同一浏览器样例的两个版本能否在分析中断后恢复就绪。",
  compare: "对比中断恢复",
  scope: "每次尝试都重置内置样例，并检查界面显示的结果。",
  repeats: "每个版本的尝试次数",
  run: "运行对照",
  cancel: "取消运行",
  retry: "重新加载演示",
  before: "修复前 · 通过",
  after: "修复后 · 通过",
  checks: "查看尝试结果",
  empty: "运行对照后，可查看每次尝试的检查结果。",
  version: "版本",
  attempt: "尝试",
  busy: "忙碌状态已清除",
  input: "输入可用",
  idle: "就绪提示可见",
  export: "导出运行记录",
  try: "手动操作两个版本",
  tryHelp: "开始分析，在完成前中断，然后用「重置」再次尝试。",
  sample: "固定样例",
  sampleName: "内置样例",
  fixtureReady: "可以继续使用样例",
  begin: "开始分析",
  interrupt: "中断",
  reset: "重置",
  case: "DrawDB #687 工程案例",
  source: "浏览器样例源码",
  local: "Safe Unfollow #163 本机演示",
};
const phases = {
  loading: ["Loading the sample…", "正在加载样例…"],
  ready: ["Ready", "就绪"],
  running: ["Running checks", "正在检查"],
  confirmed: ["Recovery verified", "恢复行为已验证"],
  inconclusive: ["Difference not confirmed", "本次未确认差异"],
  cancelled: ["Run cancelled", "运行已取消"],
  error: ["Unable to finish. Run the comparison again.", "未能完成运行，请重新运行对照。"],
  loadError: [
    "The sample could not load. Reload the demo to retry.",
    "无法加载样例，请重新加载演示。",
  ],
};
let locale = requestedLocale();
let fixtures = [];
let fixtureModule;
let attempts = [];
let phase = "loading";
let runTotal;
let running;
let evidence;

function requestedLocale() {
  const requested = new URLSearchParams(location.search).get("lang");
  if (requested === "en") return "en";
  if (requested === "zh" || requested === "zh-CN") return "zh-CN";
  const entryLocale = history.state?.reproLockLocale;
  if (entryLocale === "en" || entryLocale === "zh-CN") return entryLocale;
  return document.cookie.split(";").some((value) => value.trim() === localeCookie + "=zh-CN")
    ? "zh-CN"
    : "en";
}

function t(en, chinese) {
  return locale === "zh-CN" ? chinese : en;
}

function localize(node) {
  for (const child of node.querySelectorAll("[data-text]")) {
    if (!originalCopy.has(child)) originalCopy.set(child, child.textContent);
    child.textContent = t(originalCopy.get(child), zh[child.dataset.text]);
  }
}

function display() {
  const rows = attempts.map(({ version, index, checks }) => {
    const row = document.createElement("tr");
    for (const value of [
      versionTitle(version),
      index,
      yes(checks.busyCleared),
      yes(checks.inputEnabled),
      yes(checks.readyVisible),
    ]) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    return row;
  });
  get("attempts").replaceChildren(...rows);
  get("empty-attempts").hidden = attempts.length > 0;
  document.querySelector("#attempt-detail .table-scroll").hidden = attempts.length === 0;
  get("phase").textContent = t(...phases[phase]);
  get("timing").textContent =
    runTotal === undefined
      ? ""
      : t(
          attempts.length + " of " + runTotal + " completed",
          "已完成 " + attempts.length + " / " + runTotal,
        );
  progress.max = runTotal ?? Number(repeats.value) * 2;
  progress.value = attempts.length;
  retry.hidden = phase !== "loadError";
  for (const { version } of fixtures) {
    const side = attempts.filter((attempt) => attempt.version === version);
    get(version + "-result").textContent = side.length
      ? side.filter((attempt) => attempt.passed).length + " / " + side.length
      : "—";
  }
}

function applyLanguage(next) {
  locale = next;
  document.documentElement.lang = locale;
  document.title = t("ReproLock · Interruption recovery", "ReproLock · 中断恢复");
  localize(document);
  document.querySelector("header nav").setAttribute("aria-label", t("Demo navigation", "演示导航"));
  progress.setAttribute("aria-label", t("Completed attempts", "已完成的尝试"));
  home.setAttribute("aria-label", t("AlvenX — Back to top", "AlvenX，返回顶部"));
  const other = t("zh-CN", "en");
  const destination = new URL(location.href);
  destination.searchParams.set("lang", other);
  language.href = destination.href;
  language.lang = other;
  language.hreflang = other;
  language.setAttribute("aria-label", t("简体中文", "English"));
  language.querySelector(".ax-glass-nav-label").textContent = t("中文", "English");
  get("case-link").href =
    "https://alvenx.com/notes/engineering/verified-browser-regression" + t("", "-zh");
  for (const { version, app } of fixtures) {
    app.node.querySelector(".fixture-heading").textContent = versionTitle(version);
    app.localize();
  }
  display();
}

language.addEventListener("click", (event) => {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  event.preventDefault();
  const destination = new URL(location.href);
  const next = t("zh-CN", "en");
  destination.searchParams.set("lang", next);
  history.replaceState({ ...history.state, reproLockLocale: locale }, "");
  history.pushState({ ...history.state, reproLockLocale: next }, "", destination);
  document.cookie =
    localeCookie +
    "=" +
    (next === "zh-CN" ? "zh-CN; Max-Age=31536000" : "; Max-Age=0") +
    "; Path=/; SameSite=Lax";
  applyLanguage(next);
});
window.addEventListener("popstate", () => applyLanguage(requestedLocale()));
home.addEventListener("click", () => {
  if (window.scrollY === 0) return;
  window.scrollTo({
    top: 0,
    left: window.scrollX,
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
  });
});
retry.addEventListener("click", () => location.reload());
repeats.addEventListener("change", display);

async function run() {
  if (running || !fixtureModule) return;
  const controller = new AbortController();
  running = controller;
  const count = Number(repeats.value);
  const startedAt = new Date().toISOString();
  attempts = [];
  runTotal = count * fixtures.length;
  evidence = undefined;
  start.disabled = true;
  stop.disabled = false;
  repeats.disabled = true;
  download.disabled = true;
  phase = "running";
  fixtures.forEach(({ app }) => {
    app.reset();
    app.lock(true);
  });
  display();
  let state = "completed";
  let differential = null;
  try {
    for (const { version, app } of fixtures) {
      for (let index = 1; index <= count; index += 1) {
        controller.signal.throwIfAborted();
        app.reset();
        const pending = app.begin(1500);
        try {
          await fixtureModule.pause(160, controller.signal);
          app.interrupt();
          await pending;
          controller.signal.throwIfAborted();
          const checks = fixtureModule.observeFixture(app.node, readyLabel());
          attempts.push({ version, index, checks, passed: Object.values(checks).every(Boolean) });
          display();
          await fixtureModule.pause(100, controller.signal);
        } finally {
          if (controller.signal.aborted) {
            app.reset();
            await pending;
          }
        }
      }
    }
    const before = attempts.filter((attempt) => attempt.version === "before");
    const after = attempts.filter((attempt) => attempt.version === "after");
    differential =
      before.length === count &&
      after.length === count &&
      before.every((attempt) => !attempt.passed) &&
      after.every((attempt) => attempt.passed);
    phase = differential ? "confirmed" : "inconclusive";
  } catch {
    state = controller.signal.aborted ? "cancelled" : "error";
    phase = state;
  } finally {
    evidence = {
      protocol: "reprolock-browser-interruption-v1",
      caseId,
      sourceTag,
      source: "fresh-browser-fixtures",
      requestedAttemptsPerVersion: count,
      state,
      differential,
      startedAt,
      finishedAt: new Date().toISOString(),
      attempts,
    };
    running = undefined;
    start.disabled = false;
    stop.disabled = true;
    repeats.disabled = false;
    download.disabled = attempts.length === 0;
    fixtures.forEach(({ app }) => {
      if (state !== "completed") app.reset();
      app.lock(false);
    });
    display();
  }
}

start.addEventListener("click", run);
stop.addEventListener("click", () => running?.abort());
download.addEventListener("click", () => {
  if (!evidence) return;
  const blob = new Blob([JSON.stringify(evidence, null, 2) + "\n"], { type: "application/json" });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = "reprolock-browser-evidence.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
});

applyLanguage(locale);
try {
  fixtureModule = await import("./fixture.js");
  fixtures = ["before", "after"].map((version) => {
    const node = get("fixture").content.firstElementChild.cloneNode(true);
    node.dataset.version = version;
    get("fixtures").append(node);
    const app = fixtureModule.createFixture(node, version === "after", (key) =>
      key === "ready" ? readyLabel() : t("Analyzing sample…", "正在分析样例…"),
    );
    return { version, app };
  });
  phase = "ready";
  start.disabled = false;
  applyLanguage(locale);
} catch {
  phase = "loadError";
  display();
}
