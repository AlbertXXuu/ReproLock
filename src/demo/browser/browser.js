import { createFixture, observeFixture, pause } from "./fixture.js";

const url = new URL(location.href);
const chinese = ["zh", "zh-CN"].includes(url.searchParams.get("lang"));
const t = (en, zh) => chinese ? zh : en;
const zh = {
  skip: "跳到验证", demos: "全部演示", description: "在两个可操作的浏览器样例中执行同样的中断，并检查界面能否恢复。",
  compare: "运行实时对照", scope: "使用浏览器内置的样例。每次尝试都从初始状态开始，并检查实际呈现的界面。",
  repeats: "每个版本的尝试次数", run: "运行对照", cancel: "取消运行", ready: "就绪",
  before: "修复前 · 通过", after: "修复后 · 通过", checks: "查看每次检查", version: "版本",
  attempt: "尝试", busy: "忙碌状态已清除", input: "输入可用", idle: "就绪提示可见", export: "导出运行记录",
  try: "自己操作两个版本", tryHelp: "开始分析，并在完成前中断。",
  sample: "样例", sampleName: "内置样例", fixtureReady: "可以继续选择样例",
  begin: "开始分析", interrupt: "中断", reset: "重置", case: "工程案例", source: "浏览器演示源码", local: "本机完整 Playwright 演示",
};
function localize(node) {
  if (!chinese) return;
  for (const child of node.querySelectorAll("[data-text]")) child.textContent = zh[child.dataset.text];
}
localize(document);
document.documentElement.lang = t("en", "zh-CN");
const get = id => document.getElementById(id);
const language = get("language");
if (chinese) {
  url.searchParams.delete("lang");
  language.href = url.href;
  language.querySelector(".ax-glass-nav-label").textContent = "English";
  language.lang = "en";
  language.setAttribute("aria-label", "English");
}
const home = document.querySelector("[data-alvenx-home]");
home.setAttribute("aria-label", t("AlvenX — Back to top", "AlvenX，返回顶部"));
home.addEventListener("click", () => {
  if (window.scrollY === 0) return;
  window.scrollTo({ top: 0, left: window.scrollX,
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
});
const readyLabel = t("Ready for another sample", zh.fixtureReady);
const fixtures = ["before", "after"].map((version, index) => {
  const node = get("fixture").content.firstElementChild.cloneNode(true);
  localize(node);
  node.dataset.version = version;
  const label = index ? t("After fix", "修复后") : t("Before fix", "修复前");
  node.querySelector(".fixture-heading").textContent = label;
  get("fixtures").append(node);
  return {
    label,
    version,
    app: createFixture(node, Boolean(index), { ready: readyLabel, analyzing: t("Analyzing sample…", "正在分析样例…") }),
  };
});
const start = get("start");
const stop = get("cancel");
const repeats = get("repeats");
const progress = get("progress");
const download = get("export");
let running;
let evidence;
const yes = value => value ? t("Yes", "是") : t("No", "否");

function display(attempts) {
  const rows = attempts.map(({ label, index, checks }) => {
    const row = document.createElement("tr");
    for (const value of [label, index, yes(checks.busyCleared), yes(checks.inputEnabled), yes(checks.readyVisible)]) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    return row;
  });
  get("attempts").replaceChildren(...rows);
  progress.value = attempts.length;
  for (const { version } of fixtures) {
    const side = attempts.filter(attempt => attempt.version === version);
    get(`${version}-result`).textContent = side.length ? `${side.filter(attempt => attempt.passed).length} / ${side.length}` : "—";
  }
}

async function run() {
  if (running) return;
  const controller = new AbortController();
  running = controller;
  const count = Number(repeats.value);
  const attempts = [];
  const startedAt = new Date().toISOString();
  evidence = undefined;
  start.disabled = true;
  stop.disabled = false;
  repeats.disabled = true;
  download.disabled = true;
  progress.max = count * fixtures.length;
  get("phase").textContent = t("Running live checks", "正在实时检查");
  get("timing").textContent = "";
  fixtures.forEach(({ app }) => { app.reset(); app.lock(true); });
  display(attempts);
  let state = "completed";
  try {
    for (const { label, version, app } of fixtures) {
      for (let index = 1; index <= count; index += 1) {
        controller.signal.throwIfAborted();
        app.reset();
        const pending = app.begin(1500);
        try {
          await pause(160, controller.signal);
          app.interrupt();
          await pending;
          controller.signal.throwIfAborted();
          const checks = observeFixture(app.node, readyLabel);
          attempts.push({ version, label, index, checks, passed: Object.values(checks).every(Boolean) });
          display(attempts);
          get("timing").textContent = t(`${attempts.length} of ${progress.max} completed`, `已完成 ${attempts.length} / ${progress.max}`);
          await pause(100, controller.signal);
        } finally {
          if (controller.signal.aborted) { app.reset(); await pending; }
        }
      }
    }
    const before = attempts.filter(attempt => attempt.version === "before");
    const after = attempts.filter(attempt => attempt.version === "after");
    if (before.every(attempt => !attempt.passed) && after.every(attempt => attempt.passed)) {
      get("phase").textContent = t("Recovery verified", "恢复行为已验证");
    } else {
      get("phase").textContent = t("Difference not confirmed", "本次未确认差异");
    }
  } catch {
    state = controller.signal.aborted ? "cancelled" : "error";
    get("phase").textContent = state === "cancelled" ? t("Run cancelled", "运行已取消") : t("Unable to finish", "未能完成运行");
  } finally {
    evidence = { protocol: "reprolock-browser-interruption-v1", source: "fresh-browser-fixtures",
      state, startedAt, finishedAt: new Date().toISOString(),
      attempts: attempts.map(({ version, index, checks, passed }) => ({ version, index, checks, passed })) };
    running = undefined;
    start.disabled = false;
    stop.disabled = true;
    repeats.disabled = false;
    download.disabled = attempts.length === 0;
    fixtures.forEach(({ app }) => app.lock(false));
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
