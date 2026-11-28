// node e2e/history-flow.mjs web/dist. All inputs are local, and recognition is intercepted.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { webkit } from "playwright";
import { launchBrowser, serveBuild } from "./ui-browser.mjs";

const out = path.resolve("evidence/ui/v10-u3");
await mkdir(out, { recursive: true });
const site = await serveBuild(process.argv[2] ?? "web/dist");
const baseline = process.argv.includes("--baseline");
const catalog = JSON.parse(await readFile("web/public/library/index.json", "utf8"));
const duck = catalog.models.find(m => m.id === "duck-small");
const model = { ...duck, steps: duck.placements };
const match = { modelId: model.id, adaptive: false, buildable: true, missing: [], missingCount: 0,
  nearlyBuildable: false, assignment: model.steps.map(row => row.map(p => p.colour)),
  assigned: model.steps.map(row => row.map(() => true)), pieces: 9, score: 1 };
const plan = { key: "f:duck-small", model, match, step: 0, detFor: model.steps.map(row => row.map(() => null)) };
const frame = (page, name) => page.waitForFunction(screen => document.body.dataset.screen === screen, name);
const back = (page, screen) => page.evaluate(() => history.back()).then(() => frame(page, screen));
const replayModule = /\/assets\/recognize-01-r1-[\w-]+\.js$/;

async function exercise(browser, engine, width, height) {
  const context = await browser.newContext({
    viewport: { width, height }, locale: "zh-CN", isMobile: width < 600, hasTouch: width < 600,
  });
  const errors = [], requests = [];
  await context.route("**/recognize", route => { requests.push(route.request().url()); return route.abort(); });
  context.on("page", p => p.on("pageerror", e => errors.push(e.message)));
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const id = label => page.getByTestId(label);
  const info = { engine, viewport: [width, height] };
  try {
    await page.route("**/origin-check", route => route.fulfill({ contentType: "text/html", body: '<a href="/?mock=1">打开积木</a>' }));
    await page.goto(site.url + "/origin-check");
    await page.getByRole("link").click();
    await frame(page, "home");
    const initial = await page.evaluate(() => history.length);
    await id("entry-base").click();
    await id("category-toy").click();
    await page.getByRole("button", { name: "动物", exact: true }).click();
    const choice = id("target-card").filter({ hasNot: page.locator(".entry-variants") }).last();
    await choice.scrollIntoViewIfNeeded();
    const from = await page.evaluate(() => scrollY);
    assert.ok(from > 0);
    await choice.click();
    await frame(page, "photo-guide");
    assert.equal(await id("photo-consent").count(), 0);
    const beforeReload = await page.evaluate(() => history.length);
    assert.equal(beforeReload - initial, 2);
    await page.reload();
    await frame(page, "photo-guide");
    assert.equal(await page.evaluate(() => history.length), beforeReload);
    assert.equal(new URL(page.url()).searchParams.get("mock"), "1");
    await id("pick-photo").click();
    await id("photo-consent").waitFor();
    await page.evaluate(() => history.back());
    await id("photo-consent").waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => document.body.dataset.screen), "photo-guide");
    await back(page, "target");
    await choice.waitFor();
    assert.equal(await id("category-toy").getAttribute("aria-pressed"), "true");
    assert.equal(await page.getByRole("button", { name: "动物", exact: true }).getAttribute("aria-pressed"), "true");
    const restored = await page.evaluate(() => scrollY);
    assert.ok(Math.abs(from - restored) <= 2, JSON.stringify({ from, restored }));
    assert.equal(await page.locator(".route-frame").getAttribute("data-motion"), "back");
    if (engine === "webkit" && width === 375) {
      await page.screenshot({ path: path.join(out, "target-return-webkit-375.png") });
    }
    await back(page, "home");
    const tabLength = await page.evaluate(() => history.length);
    await id("nav-inventory").click();
    await frame(page, "inventory");
    await id("nav-works").click();
    await frame(page, "works");
    assert.equal(await page.evaluate(() => history.length), tabLength);
    await back(page, "home");
    await page.evaluate(() => history.back());
    await page.waitForURL("**/origin-check");
    Object.assign(info, { guideAddedEntries: beforeReload-initial, overlayBackStayedOnGuide: true, targetScroll: [from, restored],
      tabLengthDelta: 0, rootBackLeftApp: true, reloadLengthDelta: 0 });

    // A shared build link without a saved model resolves to Home once, even after a reload.
    await page.goto(site.url + "/?mock=1#build");
    await frame(page, "home");
    await page.reload();
    await frame(page, "home");
    assert.equal(new URL(page.url()).search, "?mock=1");
    await page.evaluate(() => history.back());
    await page.waitForURL("**/origin-check");
    info.unavailableDeepLinkBack = "left app from home";

    // A directly opened route and its transient layer survive browser navigation and refresh.
    await page.goto(site.url + "/?mock=1#inventory");
    await frame(page, "inventory");
    await id("inventory-add").click();
    const sheet = page.locator(".sheet");
    await sheet.waitFor();
    const head = page.locator(".sheet-head");
    await page.waitForTimeout(300);
    const pos = await head.boundingBox();
    await page.mouse.move(pos.x + pos.width/2, pos.y + 13);
    await page.mouse.down();
    await page.mouse.move(pos.x + pos.width/2, pos.y + 153, { steps: 10 });
    await page.mouse.up();
    await sheet.waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("modal-scroll-lock")), false);
    await id("inventory-add").click();
    await sheet.waitFor();
    await page.reload();
    await frame(page, "inventory");
    await page.waitForFunction(() => !history.state.dialog);
    assert.equal(await sheet.count(), 0);
    await back(page, "home");
    info.sheetDragPx = 140;
    info.reloadedSheetBack = "home";

    for (const [button, expected] of [["take-photo", "camera-input"], ["pick-photo", "file-input"]]) {
      const fresh = await context.newPage();
      await fresh.goto(site.url + "/?mock=1#photo-guide");
      await frame(fresh, "photo-guide");
      await fresh.getByTestId(button).click();
      const consent = fresh.getByTestId("photo-consent");
      await consent.waitFor();
      const capture = fresh.waitForEvent("filechooser");
      await fresh.getByTestId("agree").click();
      const chooser = await capture;
      assert.equal(await chooser.element().getAttribute("data-testid"), expected);
      await chooser.setFiles([]);
      await consent.waitFor({ state: "detached" });
      await fresh.evaluate(() => { const s = JSON.parse(localStorage.getItem("pinsha-state-v1")); s.consented = false; localStorage.setItem("pinsha-state-v1", JSON.stringify(s)); });
      await fresh.close();
    }
    info.cameraAndAlbumPicker = true;

    // Gate the recorded response, cancel via the real UI, then release it and verify the source wins.
    for (const origin of ["home", "photo-guide", "inventory", "build", "results", "plans"]) {
      const fresh = await context.newPage();
      await fresh.addInitScript(({ origin, plan }) => {
        localStorage.setItem("pinsha-state-v1", JSON.stringify({ screen: origin, consented: false, plan, selected: plan }));
      }, { origin, plan });
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      await fresh.route(replayModule, async route => { await gate; await route.continue().catch(() => {}); });
      try {
        await fresh.goto(site.url + "/?mock=real01#" + origin);
        await frame(fresh, origin);
        if (origin === "inventory") await fresh.getByTestId("inventory-photo").click();
        const recommendation = origin === "results" || origin === "plans";
        if (recommendation) await fresh.getByTestId("retake").click();
        if (origin === "build") {
          await fresh.getByTestId("step-part").first().click();
          await fresh.getByRole("button", { name: /重拍一张/ }).click();
        }
        await Promise.all([fresh.waitForRequest(replayModule, { timeout: 10000 }), fresh.getByTestId("sample-1").click()]);
        assert.equal(await fresh.getByTestId("photo-consent").count(), 0);
        await fresh.getByRole("button", { name: "取消识别" }).click();
        const cancelScreen = recommendation ? "photo-guide" : origin;
        await frame(fresh, cancelScreen);
        release();
        await fresh.waitForFunction(() => performance.getEntriesByType("resource").some(r => /\/recognize-01-r1-/.test(r.name)));
        assert.equal(await fresh.evaluate(() => JSON.parse(localStorage.getItem("pinsha-state-v1")).screen), cancelScreen);
        if (recommendation) {
          await fresh.getByTestId("back").click();
          await frame(fresh, origin);
        }
      } finally { release(); await fresh.close(); }
    }
    info.cancelledTo = ["home", "photo-guide", "inventory", "build"];
    info.recommendationAppendCancelled = { results: ["photo-guide", "results"], plans: ["photo-guide", "plans"] };

    await page.goto(site.url + "/?mock=1#home");
    await frame(page, "home");
    const beforeResult = await page.evaluate(() => history.length);
    await id("sample-1").click();
    await frame(page, "results");
    info.homeToResultsAddedEntries = await page.evaluate(() => history.length) - beforeResult;
    assert.equal(info.homeToResultsAddedEntries, 1);
    await id("plan-card").first().click();
    await id("start-build").click();
    await frame(page, "build");
    await id("step-part").first().click();
    await page.locator(".sheet").waitFor();
    await page.goBack({ waitUntil: "commit" });
    await page.locator(".sheet").waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => document.body.dataset.screen), "build");
    await back(page, "detail");
    await back(page, "results");
    await back(page, "home");
    info.buildSystemBack = ["close find", "detail", "results", "home"];

    await page.goto(site.url + "/?mock=real01#home");
    await frame(page, "home");
    await id("take-photo").click();
    await frame(page, "photo-guide");
    let resume;
    const response = new Promise(resolve => { resume = resolve; });
    await page.route(replayModule, async route => { await response; await route.continue().catch(() => {}); });
    try {
      await Promise.all([page.waitForRequest(replayModule, { timeout: 10000 }), id("sample-1").click()]);
      await page.reload();
      await frame(page, "photo-guide");
      await page.waitForFunction(() => history.state.route.screen === "photo-guide");
    } finally { resume(); }
    await back(page, "home");
    info.refreshedInterruptedScan = ["photo-guide", "home"];
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    return info;
  } finally { await context.close(); }
}

async function oldBrowserFlow(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 600, hasTouch: width < 600 });
  try {
    await page.route("**/recognize", () => { throw Error("Unexpected recognition request"); });
    await page.route("**/origin-check", route => route.fulfill({ contentType: "text/html", body: '<a href="/?mock=1">打开积木</a>' }));
    await page.goto(site.url + "/origin-check");
    await page.getByRole("link").click();
    await frame(page, "home");
    const initial = await page.evaluate(() => history.length);
    await page.getByTestId("take-photo").click();
    await frame(page, "photo-guide");
    await page.getByTestId("photo-consent").waitFor();
    const consentOnGuideEntry = await page.getByTestId("photo-consent").isVisible();
    await page.getByRole("button", { name: "先不拍" }).click();
    await page.getByTestId("back").click();
    await page.getByTestId("sample-1").click();
    await frame(page, "results");
    const homeToResultsAddedEntries = await page.evaluate(() => history.length) - initial;
    await page.getByTestId("plan-card").first().click();
    await page.getByTestId("start-build").click();
    await frame(page, "build");
    await page.evaluate(() => history.back());
    await page.waitForURL("**/origin-check");
    return { viewport: [width, height], consentOnGuideEntry, homeToResultsAddedEntries, buildBack: "left app" };
  } finally { await page.close(); }
}

const results = [];
try {
  for (const engine of baseline ? ["chromium"] : ["chromium", "webkit"]) {
    const browser = engine === "chromium" ? await launchBrowser() : await webkit.launch();
    try {
      for (const [w,h] of engine === "chromium" ? [[390,844],[375,667],[1280,800]] : [[390,844],[375,667]]) {
        const result = baseline ? await oldBrowserFlow(browser,w,h) : await exercise(browser,engine,w,h);
        results.push(result);
        console.log(result);
      }
    } finally { await browser.close(); }
  }
  await writeFile(path.join(out,baseline ? "history-before.json" : "history-flow.json"), JSON.stringify(results,null,2) + "\n");
} finally { site.close(); }
