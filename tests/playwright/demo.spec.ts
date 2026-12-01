/// <reference lib="dom" />
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { startDemo } from "../../src/demo/server.ts";

let temporary: string;
let demo: Awaited<ReturnType<typeof startDemo>>;
test.beforeAll(async () => {
  temporary = await mkdtemp(join(tmpdir(), "reprolock-demo-ui-"));
  const config = join(temporary, "config.json");
  await writeFile(
    config,
    JSON.stringify({
      targets: {
        "pre-fix": join(temporary, "missing-pre"),
        "post-fix": join(temporary, "missing-post"),
      },
    }),
  );
  demo = await startDemo({ configPath: config, port: 0 });
});
test.afterAll(async () => {
  await demo?.close();
  if (temporary) await rm(temporary, { recursive: true, force: true });
});

test("Demo loads standalone brand resources and preserves canonical responsive header geometry", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(demo.address);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const home = page.getByRole("button", { name: "AlvenX — Back to top", exact: true });
  await expect(home).toHaveAttribute("type", "button");
  await expect(home).toHaveAttribute("data-alvenx-home", "");
  await expect(page.locator("#history-verification")).toContainText("frozen inputs verified");
  await expect(page.locator("#history-verification")).toHaveClass(/confirmed/u);
  expect(
    await page
      .locator("#history-verification")
      .evaluate((element) => getComputedStyle(element).color),
  ).toBe("rgb(37, 99, 235)");
  await page.locator("#verification").evaluate((element) => element.classList.add("confirmed"));
  expect(
    await page.locator("#verification").evaluate((element) => getComputedStyle(element).color),
  ).toBe("rgb(37, 99, 235)");
  const start = page.getByRole("button", { name: "Run 20 + 20 checks", exact: true });
  await expect(start.locator('span[aria-hidden="true"]')).toHaveText("↗");
  await expect(start).toHaveAccessibleName("Run 20 + 20 checks");
  const startBox = await start.boundingBox();
  expect(startBox?.height).toBeGreaterThanOrEqual(58);
  expect(startBox?.width).toBeGreaterThanOrEqual(44);
  await expect(start).toHaveCSS("text-decoration-line", "none");
  expect(
    await page
      .locator("a")
      .evaluateAll((links) => links.filter((link) => /[↗→↓]/u.test(link.textContent ?? "")).length),
  ).toBe(0);
  const restingBackground = await start.evaluate(
    (element) => getComputedStyle(element, "::before").backgroundColor,
  );
  await start.hover();
  await expect
    .poll(() => start.evaluate((element) => getComputedStyle(element, "::before").backgroundColor))
    .not.toBe(restingBackground);
  for (const width of [390, 900, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(() => document.fonts.ready);
    const metricLayout = await page.locator(".metrics > div").evaluateAll((cells) => ({
      rows: new Set(cells.map((cell) => Math.round(cell.getBoundingClientRect().top))).size,
      labelsFit: cells.every((cell) => {
        const label = cell.querySelector("span")!;
        return label.getBoundingClientRect().right <= cell.getBoundingClientRect().right + 1;
      }),
    }));
    expect(metricLayout).toEqual({ rows: width === 390 ? 2 : 1, labelsFit: true });
    const styles = await page.locator(".ax-product-header").evaluate((header) => {
      const style = getComputedStyle(header);
      const logo = header.querySelector("img");
      const fill = getComputedStyle(header, "::before");
      const rim = getComputedStyle(header, "::after");
      return {
        top: style.top,
        padding: style.padding,
        gap: style.gap,
        radius: style.borderRadius,
        minHeight: style.minHeight,
        logoWidth: logo?.getBoundingClientRect().width,
        loaded: logo?.complete && (logo?.naturalWidth ?? 0) > 0,
        overflow: document.documentElement.scrollWidth > innerWidth,
        font: getComputedStyle(document.body).fontFamily,
        fontReady: document.fonts.check('16px "Instrument Sans"'),
        fillSegments: fill.clipPath.match(/curve by /gu)?.length,
        rimSegments: rim.clipPath.match(/curve by /gu)?.length,
      };
    });
    expect(styles).toEqual({
      top: "14px",
      padding: "12px 18px 12px 22px",
      gap: "28px",
      radius: "26px",
      minHeight: "70px",
      logoWidth: 160,
      loaded: true,
      overflow: false,
      font: '"Instrument Sans", MiSans, "Microsoft YaHei UI", "PingFang SC", Arial, sans-serif',
      fontReady: true,
      fillSegments: 8,
      rimSegments: 16,
    });
  }
  await start.focus();
  expect(await start.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe("solid");
  await home.focus();
  expect(await home.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe("solid");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe(
    "auto",
  );
  for (const resource of [
    "alvenx-wordmark.svg",
    "alvenx-monogram.svg",
    "alvenx-ui.css",
    "alvenx-glass-controls.css",
    "InstrumentSans-wdth-wght.woff2",
    "InstrumentSans-OFL.txt",
  ])
    expect((await page.request.get(`${demo.address}/assets/${resource}`)).ok()).toBe(true);
  expect(errors).toEqual([]);
});

test("MiSans renders Chinese from local subsets and preserves code typography", async ({
  page,
}) => {
  const failed: string[] = [];
  page.on("requestfailed", (request) => failed.push(request.url()));
  await page.goto(demo.address);
  await page.locator(".case-description").evaluate((element) => {
    element.replaceChildren();
    for (const weight of [400, 500, 600, 700]) {
      const text = document.createElement("span");
      text.id = `chinese-${weight}`;
      text.style.fontWeight = String(weight);
      text.textContent = "中文输入模型运行结果验证";
      element.append(text);
      const punctuation = document.createElement("span");
      punctuation.id = `punctuation-${weight}`;
      punctuation.style.fontWeight = String(weight);
      punctuation.textContent = "中文问题？撤销／重做";
      element.append(punctuation);
    }
  });
  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  for (const weight of [400, 500, 600, 700]) {
    const { nodeId } = await cdp.send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector: `#chinese-${weight}`,
    });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    const expectedFace = {
      400: "MiSans-Regular",
      500: "MiSans-Medium",
      600: "MiSans-Semibold",
      700: "MiSans-Bold",
    }[weight];
    expect(
      fonts.some(
        (font) =>
          font.isCustomFont && font.postScriptName === expectedFace && font.glyphCount === 12,
      ),
      JSON.stringify({ weight, fonts }),
    ).toBe(true);
    const punctuation = await cdp.send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector: `#punctuation-${weight}`,
    });
    const punctuationFonts = (
      await cdp.send("CSS.getPlatformFontsForNode", { nodeId: punctuation.nodeId })
    ).fonts;
    expect(punctuationFonts.reduce((total, font) => total + font.glyphCount, 0)).toBe(10);
    expect(
      punctuationFonts.every((font) => font.isCustomFont && font.postScriptName === expectedFace),
    ).toBe(true);
  }
  const code = page.locator("#pre-revision");
  expect(await code.evaluate((element) => getComputedStyle(element).fontFamily)).toContain(
    "monospace",
  );
  const css = await page.request.get(`${demo.address}/assets/fonts/misans/misans.css`);
  expect(css.headers()["content-type"]).toContain("text/css");
  expect(await css.text()).not.toContain("https://cdn-font");
  const license = await page.request.get(
    `${demo.address}/assets/fonts/misans/MiSans-License-Agreement.pdf`,
  );
  expect(license.headers()["content-type"]).toBe("application/pdf");
  expect((await license.body()).subarray(0, 5).toString()).toBe("%PDF-");
  expect(
    (await page.request.get(`${demo.address}/assets/fonts/misans/nonexistent.woff2`)).status(),
  ).toBe(404);
  expect(failed).toEqual([]);
  await cdp.detach();
});

test("Code renders Latin monospace and Chinese MiSans in the same actual node", async ({
  page,
}) => {
  await page.goto(demo.address);
  const code = page.locator("#pre-revision");
  await code.evaluate((element) => {
    element.replaceChildren();
    for (const [id, content] of [
      ["code-latin", "ABC 123"],
      ["code-chinese", "中文问题？撤销／重做"],
    ] as const) {
      const span = document.createElement("span");
      span.id = id;
      span.textContent = content;
      element.append(span);
    }
  });
  await page.evaluate(async () => {
    const element = document.querySelector("#pre-revision") as HTMLElement;
    const style = getComputedStyle(element);
    await document.fonts.load(
      `${style.fontWeight} ${style.fontSize} MiSans`,
      "中文问题？撤销／重做",
    );
    await document.fonts.ready;
  });
  const stack = await code.evaluate((element) => getComputedStyle(element).fontFamily);
  expect(stack).toBe(
    '"Cascadia Code", SFMono-Regular, Menlo, Consolas, "Liberation Mono", MiSans, monospace',
  );
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument");
    const fontsFor = async (selector: string) => {
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      return (await cdp.send("CSS.getPlatformFontsForNode", { nodeId })).fonts;
    };
    const chinese = await fontsFor("#code-chinese");
    expect(chinese.reduce((count, font) => count + font.glyphCount, 0)).toBe(10);
    expect(chinese.every((font) => font.isCustomFont && /^MiSans-/.test(font.postScriptName))).toBe(
      true,
    );
    const latin = await fontsFor("#code-latin");
    expect(latin.length).toBeGreaterThan(0);
    expect(
      latin.every((font) =>
        /Cascadia|SFMono|Menlo|Consolas|LiberationMono/i.test(font.postScriptName),
      ),
    ).toBe(true);
    const advances = await page.locator("#code-latin").evaluate((element) => {
      const node = element.firstChild as Text;
      return [...node.data].map((_, index) => {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + 1);
        return range.getBoundingClientRect().width;
      });
    });
    expect(Math.max(...advances) - Math.min(...advances)).toBeLessThan(0.1);
  } finally {
    await cdp.detach();
  }
});

test("Demo rejects an oversized retained export before parsing it", async ({ request }) => {
  const id = "99999999T999999Z-deadbeef";
  const run = join(process.cwd(), "output", "demo", id);
  try {
    await mkdir(run, { recursive: true });
    await writeFile(join(run, "export.json"), Buffer.alloc(8_388_609, 123));
    const response = await request.get(`${demo.address}/api/export/${id}`);
    expect(response.status()).toBe(500);
    expect(await response.json()).toEqual({
      error: "Local operation failed; check prerequisites or retained run files",
    });
  } finally {
    await rm(run, { recursive: true, force: true });
  }
});

test("saved startup failure survives header home activation without navigation or reloading", async ({
  page,
}) => {
  await page.goto(demo.address);
  await page.getByRole("button", { name: "Run 20 + 20 checks" }).click();
  await expect(page.locator("#state-badge")).toHaveText("Startup failed");
  await expect(page.locator("#observed-count")).toContainText("0 completed");
  await expect(page.locator("#verification")).toContainText("20 + 20 differential: Unconfirmed");
  await expect(page.locator("#history-verification")).toContainText("Stored bundle:");
  const id = (await page.locator("#run-id").innerText()).replace("output/demo/", "");
  await page.locator("#retained-runs").getByText(id, { exact: true }).click();
  await expect(page.locator("#state-badge")).toHaveText("Saved run · Startup failed");
  await expect(page.locator("#timing")).toContainText("Not re-executed");
  const exported = await page.request.get(`${demo.address}/api/export/${id}`);
  expect((await exported.json()).schemaVersion).toBe(1);

  await page.getByRole("link", { name: "ReproLock", exact: true }).click();
  await page.getByText("Inspect the frozen test", { exact: true }).click();
  const retainedState = () =>
    page.evaluate(() => ({
      url: location.href,
      historyLength: history.length,
      historyState: history.state,
      documentStarted: performance.timeOrigin,
      run: document.querySelector(".run-panel")?.textContent,
      export: document.querySelector("#export")?.getAttribute("href"),
      sourceOpen: document.querySelector(".source-detail")?.hasAttribute("open"),
    }));
  const before = await retainedState();
  expect(before.url).toContain("#main");
  expect(before.sourceOpen).toBe(true);
  const home = page.getByRole("button", { name: "AlvenX — Back to top", exact: true });
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    await page.emulateMedia({ reducedMotion });
    for (const activation of ["click", "Enter", "Space"]) {
      await page.evaluate(() =>
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }),
      );
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      if (activation === "click") await home.click();
      else await home.press(activation);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      expect(await retainedState()).toEqual(before);
    }
    await home.click();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(await retainedState()).toEqual(before);
  }
});

test("saved run controls reflect a start request still pending after execution finishes", async ({
  page,
}) => {
  const release = Promise.withResolvers<void>();
  const received = Promise.withResolvers<void>();
  await page.route("**/api/start", async (route) => {
    const response = await route.fetch();
    received.resolve();
    await release.promise;
    await route.fulfill({ response });
  });
  try {
    await page.goto(demo.address);
    await page.getByRole("button", { name: "Run 20 + 20 checks" }).click();
    await received.promise;
    await expect(page.locator("#state-badge")).toHaveText("Startup failed");
    const id = (await page.locator("#run-id").innerText()).replace("output/demo/", "");
    const saved = page.locator("#retained-runs").getByText(id, { exact: true });
    await expect(saved).toHaveAttribute("aria-disabled", "true");
    let savedRequests = 0;
    page.on("request", (request) => {
      if (request.url().includes(`/api/run/${id}`)) savedRequests++;
    });
    await saved.dispatchEvent("click");
    expect(savedRequests).toBe(0);
    release.resolve();
    await expect(saved).toHaveAttribute("aria-disabled", "false");
    await saved.click();
    await expect(page.locator("#state-badge")).toHaveText("Saved run · Startup failed");
    await page.waitForResponse((response) => response.url() === `${demo.address}/api/state`);
    await expect(page.locator("#state-badge")).toHaveText("Saved run · Startup failed");
  } finally {
    release.resolve();
  }
});

test("concurrent controls admit exactly one configured run and reject foreign control requests", async ({
  page,
}) => {
  await page.goto(demo.address);
  const statuses = await page.evaluate(async () => {
    const token = document.querySelector<HTMLMetaElement>('meta[name="demo-token"]')?.content ?? "";
    return Promise.all(
      [1, 2].map(
        async () =>
          (
            await fetch("/api/start", {
              method: "POST",
              headers: { "content-type": "application/json", "x-demo-token": token },
              body: "{}",
            })
          ).status,
      ),
    );
  });
  expect(statuses.sort()).toEqual([202, 409]);
  const rejected = await page.request.post(`${demo.address}/api/start`, {
    data: {},
    headers: { Origin: "https://example.invalid" },
  });
  expect(rejected.status()).toBe(403);
  await expect(page.locator("#state-badge")).toHaveText("Startup failed");
});
