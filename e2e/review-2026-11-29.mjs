// Product review walk-through for docs/reviews/product-review-2026-11-29.md.
//   node e2e/review-2026-11-29.mjs mock   # mock flows, Chromium + WebKit at 375×667, no recognition requests
//   node e2e/review-2026-11-29.mjs real   # the three bundled samples, one real request each, serially (Chromium)
//   node e2e/review-2026-11-29.mjs fps    # frame rate while rotating a ≥40-piece model in the build view
// Serves the production build in web/dist with vite preview on 5374 (no CSP). Only ordinary clicks are used:
// no storage edits, no route jumps. Real requests go to 127.0.0.1:8273 through a Playwright pass-through that
// only adds a CORS header (8273 allows 5273 origins only).
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, webkit } from "playwright";
import { preview } from "vite";

const mode = process.argv[2] ?? "mock";
const out = path.resolve("evidence/review/2026-11-29");
const PORT = 5374;
const viewport = { width: 375, height: 667 };
const SAMPLE = path.resolve("web/public/samples/01.jpg");
await mkdir(out, { recursive: true });

const server = await preview({
  configFile: false, root: path.resolve("web"), logLevel: "error",
  build: { outDir: path.resolve("web/dist") },
  preview: { host: "127.0.0.1", port: PORT, strictPort: true },
});
const base = `http://127.0.0.1:${PORT}`;

const launch = engine => engine === "webkit" ? webkit.launch() : chromium.launch({ channel: "chrome" });
const screenOf = page => page.evaluate(() => document.body.dataset.screen);
const waitScreen = (page, s, timeout = 20000) => page.waitForFunction(x => document.body.dataset.screen === x, s, { timeout });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const restored = [];
/** Open the app; it restores the last screen, so tap home/back like a user until home shows. */
async function openHome(page, url) {
  await page.goto(url);
  await page.waitForFunction(() => !!document.body.dataset.screen);
  const first = await screenOf(page);
  if (first !== "home") restored.push({ url, restoredScreen: first });
  for (let i = 0; i < 6 && (await screenOf(page)) !== "home"; i++) {
    const nav = page.getByTestId("nav-home");
    if (await nav.isVisible().catch(() => false)) await nav.click();
    else await page.getByTestId("back").first().click();
    await sleep(400);
  }
  await waitScreen(page, "home");
  return first;
}

/** Per-screen checks: primary action in the first viewport, wrapped text, tap targets under 48 px. */
async function audit(page, engine, flow, name, primary) {
  await sleep(450);
  const file = `${engine}-${flow}-${name}.png`;
  await page.screenshot({ path: path.join(out, file), animations: "disabled" });
  const facts = await page.evaluate(() => {
    const visible = el => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) return null;
      return r;
    };
    const small = [];
    for (const el of document.querySelectorAll("button, a[href], [role=tab], [role=switch], input:not([type=hidden]), select")) {
      const r = visible(el);
      if (!r || el.closest("[aria-hidden=true]")) continue;
      if (r.width < 48 || r.height < 48) small.push({ label: (el.getAttribute("aria-label") || el.innerText || el.dataset.testid || el.tagName).trim().replace(/\s+/g, " ").slice(0, 40),
        w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.top + scrollY) });
    }
    const wrapped = [];
    const seen = new Set();
    for (const el of document.querySelectorAll("h1, h2, h3, p, li, small, strong, label, em, button, [role=status]")) {
      if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
      const r = visible(el);
      if (!r || el.closest("[aria-hidden=true]") || r.top > innerHeight || r.bottom < 0) continue;
      const range = document.createRange();
      range.selectNodeContents(el);
      const tops = [...range.getClientRects()].filter(x => x.width > 1).map(x => x.top).sort((a, b) => a - b);
      const lh = parseFloat(getComputedStyle(el).fontSize) || 16;
      let lines = tops.length ? 1 : 0;
      for (let i = 1; i < tops.length; i++) if (tops[i] - tops[i - 1] > lh * 0.6) lines++;
      const text = el.innerText.trim().replace(/\s+/g, " ");
      if (lines > 1 && !seen.has(text)) { seen.add(text); wrapped.push({ text: text.slice(0, 90), lines }); }
    }
    return { small, wrapped, scrollHeight: document.documentElement.scrollHeight, screen: document.body.dataset.screen };
  });
  let primaryInView = null, primaryText = null;
  if (primary) {
    const loc = page.locator(primary).first();
    if (await loc.count()) {
      const box = await loc.boundingBox();
      primaryText = (await loc.innerText()).trim().replace(/\s+/g, " ");
      primaryInView = !!box && box.y >= 0 && box.y + box.height <= viewport.height + 0.5;
    } else primaryInView = false;
  }
  return { flow, name, file, primary, primaryText, primaryInView, ...facts };
}

function makeClicker(page, counter) {
  return async (locator, label) => {
    const loc = typeof locator === "string" ? page.getByTestId(locator) : locator;
    await loc.first().click();
    counter.clicks++;
    counter.log.push(label ?? (typeof locator === "string" ? locator : "click"));
  };
}

async function upload(page, click) {
  const chooser = page.waitForEvent("filechooser", { timeout: 15000 });
  await click("pick-photo");
  const consent = page.getByTestId("photo-consent");
  let consentShown = false;
  if (await consent.isVisible({ timeout: 1500 }).catch(() => false)) {
    consentShown = true;
    await click("agree");
  }
  await (await chooser).setFiles(SAMPLE);
  return consentShown;
}

/** Accept the system's first suggestion until the target needs no more confirmation. Returns the click count. */
async function resolveTarget(page, click, cap = 120, shot) {
  const action = page.getByTestId("target-action");
  let clicks = 0, singles = 0, batches = 0;
  if (!/先确认/.test(await action.innerText())) return { clicks, singles, batches };
  await click("target-action", "先确认");
  clicks++;
  const sheet = page.getByTestId("confirm-part-sheet");
  await sheet.waitFor({ timeout: 10000 });
  if (shot) { await sleep(600); await page.screenshot({ path: path.join(out, shot), animations: "disabled" }); }
  for (let i = 0; i < cap; i++) {
    if (!(await sheet.isVisible().catch(() => false))) break;
    const batch = page.getByTestId("confirm-batch");
    const candidate = page.getByTestId("target-candidate");
    if (await batch.isVisible().catch(() => false)) { await click(batch, "这几块都对"); clicks++; batches++; }
    else if (await candidate.first().isVisible().catch(() => false)) { await click(candidate.first(), "选第一候选"); clicks++; singles++; }
    else await sleep(250);
    await sleep(350);
  }
  await sheet.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  return { clicks, singles, batches };
}

async function resultSummary(page) {
  return page.evaluate(() => {
    const t = s => document.querySelector(s)?.innerText.trim().replace(/\s+/g, " ") ?? null;
    const hero = document.querySelector('[data-testid="target-result"]');
    return {
      target: hero ? { plan: hero.dataset.plan, title: t('[data-testid="target-result"] h2'), found: t('.rv-hero-title p'),
        status: t('[data-testid="target-result"] .brick-status-text') ?? t('[data-testid="review-status"]'), action: t('[data-testid="target-action"]') } : null,
      summary: t('[data-testid="summary"]'), organize: t('[data-testid="organize-inventory"]'),
      groups: [...document.querySelectorAll(".rv-group-heading")].map(h => h.innerText.trim().replace(/\s+/g, " ")),
      cardBadges: [...document.querySelectorAll('[data-testid="plan-card"] .brick-badge')].map(b => b.innerText.trim()),
      quality: t('[data-testid="photo-quality"]'), advice: t(".rv-photo-advice"),
    };
  });
}

/** detail → build every step → done; optional reload or leave/return at step 2. */
async function buildThrough(page, engine, flow, click, audits, { interrupt, url } = {}) {
  await waitScreen(page, "detail");
  audits.push(await audit(page, engine, flow, "detail", '[data-testid="start-build"]'));
  const detailFacts = await page.evaluate(() => ({
    tags: document.querySelector(".kit-tags")?.innerText.replace(/\s+/g, " "),
    size: document.querySelector(".kit-size")?.innerText.replace(/\s+/g, " ") ?? null,
    magnet: document.querySelector(".kit-magnet")?.innerText.replace(/\s+/g, " ") ?? null,
    bomRows: document.querySelectorAll('[data-testid="bom"] li').length,
    missing: [...document.querySelectorAll('[data-testid="bom"] em')].map(e => e.innerText),
  }));
  await click("start-build");
  await waitScreen(page, "build");
  const progress = () => page.getByTestId("progress").innerText();
  const total = Number((await progress()).match(/共\s*(\d+)\s*步/)[1]);
  audits.push(await audit(page, engine, flow, "build-step1", '[data-testid="next-step"]'));
  const perStep = [];
  // photo-find on the first step
  await click(page.getByTestId("step-part").first(), "在哪");
  await page.getByTestId("photo-find").waitFor();
  audits.push(await audit(page, engine, flow, "photo-find", ".kit-find-actions .brick-button"));
  await click(page.locator(".kit-find-actions .brick-button").first(), "找到了/返回");
  await page.getByTestId("photo-find").waitFor({ state: "detached" });
  let resumed = null, resumeOpenedOn = null;
  for (let step = 1; step <= total; step++) {
    perStep.push(await page.getByTestId("step-part").count());
    if (step === 2 && interrupt === "reload") {
      await page.reload();
      await waitScreen(page, "build");
      resumed = { how: "reload", progress: await progress() };
      assert.match(resumed.progress, /第 2 步/);
    }
    if (step === 2 && interrupt === "leave") {
      const context = page.context();
      await page.close();
      page = await context.newPage();
      resumeOpenedOn = await openHome(page, url);
      const resume = page.getByTestId("resume-build");
      const label = await resume.innerText();
      audits.push(await audit(page, engine, flow, "home-resume", '[data-testid="resume-build"]'));
      const counter = click.counter;
      click = makeClicker(page, counter);
      click.counter = counter;
      await click("resume-build");
      await waitScreen(page, "build");
      resumed = { how: "leave-and-return", openedOn: resumeOpenedOn, homeButton: label.replace(/\s+/g, " "), progress: await progress() };
      assert.match(resumed.progress, /第 2 步/);
    }
    if (step === total) audits.push(await audit(page, engine, flow, "build-last", '[data-testid="next-step"]'));
    await click("next-step");
    if (step < total) await page.getByTestId("progress").filter({ hasText: `第 ${step + 1} 步` }).waitFor();
  }
  await waitScreen(page, "done");
  audits.push(await audit(page, engine, flow, "done", '[data-testid="again"]'));
  await click("again");
  audits.push(await audit(page, engine, flow, "again-options", '[data-testid="again-deduct"]'));
  await click("again-deduct");
  await waitScreen(page, "plans");
  audits.push(await audit(page, engine, flow, "plans-after-again", '[data-testid="plan-card"]'));
  return { page, click, total, partsPerStep: perStep, resumed, detailFacts };
}

function guard(page, errors, requests) {
  page.on("pageerror", e => errors.push(e.message));
  return page.route("**/recognize", route => { requests.push(route.request().url()); return route.abort(); });
}

async function targetFlow(browser, engine, category, interrupt) {
  const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, locale: "zh-CN", serviceWorkers: "block" });
  let page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [], requests = [], audits = [];
  await guard(page, errors, requests);
  context.on("page", p => guard(p, errors, requests));
  const counter = { clicks: 0, log: [] };
  let click = makeClicker(page, counter);
  click.counter = counter;
  const flow = `target-${category}`;
  const url = `${base}/?mock=1`;
  await page.goto(url);
  await waitScreen(page, "home");
  audits.push(await audit(page, engine, flow, "home", '[data-testid="take-photo"]'));
  await click(`entry-${category}`);
  await waitScreen(page, "target");
  await page.getByTestId("target-card").first().waitFor();
  audits.push(await audit(page, engine, flow, "target", '[data-testid="target-card"]'));
  const targetFacts = await page.evaluate(() => ({
    groups: [...document.querySelectorAll(".entry-groups button")].map(b => b.innerText.trim()),
    cards: [...document.querySelectorAll('[data-testid="target-card"]')].map(c => c.innerText.replace(/\s+/g, " ").trim()).slice(0, 8),
    anyButton: document.querySelector('[data-testid="target-any"]')?.innerText.trim(),
  }));
  await click(page.getByTestId("target-card").first(), "图纸卡");
  const variants = page.getByTestId("target-variants");
  let variantSheet = false;
  if (await variants.isVisible({ timeout: 1500 }).catch(() => false)) {
    variantSheet = true;
    audits.push(await audit(page, engine, flow, "target-variants", '[data-testid="target-variant"]'));
    await click(page.getByTestId("target-variant").first(), "选尺寸/款式");
  }
  await waitScreen(page, "photo-guide");
  audits.push(await audit(page, engine, flow, "photo-guide", '[data-testid="pick-photo"]'));
  const clicksToPhoto = counter.clicks;
  const consentShown = await upload(page, click);
  await waitScreen(page, "recognizing");
  audits.push(await audit(page, engine, flow, "recognizing", null));
  await waitScreen(page, "results", 30000);
  await page.getByTestId("target-result").waitFor();
  audits.push(await audit(page, engine, flow, "results", '[data-testid="target-action"]'));
  const before = await resultSummary(page);
  const review = await resolveTarget(page, click, 120, `${engine}-${flow}-confirm-sheet.png`);
  const after = await resultSummary(page);
  if (review.clicks) audits.push(await audit(page, engine, flow, "results-after-confirm", '[data-testid="target-action"]'));
  const clicksToBuildStart = counter.clicks + 2; // target-action + start-build
  await click("target-action", "开始拼/查看图纸");
  const built = await buildThrough(page, engine, flow, click, audits, { interrupt, url });
  page = built.page;
  const result = { engine, flow, category, interrupt: interrupt ?? null, targetFacts, variantSheet, consentShown, clicksToPhoto,
    clicksToBuildStart, before, review, after, steps: built.total, partsPerStep: built.partsPerStep, resumed: built.resumed,
    detail: built.detailFacts, totalClicks: counter.clicks, errors, recognitionRequests: requests.length, audits };
  return { result, context, page, click: built.click };
}

async function extras(context, page, engine, audits) {
  // "用上次的零件", my parts, my works, settings, clear data — all in the context that just finished a build.
  const counter = { clicks: 0, log: [] };
  const click = makeClicker(page, counter);
  const facts = {};
  await openHome(page, `${base}/?mock=1`);
  facts.openedOn = restored.at(-1)?.restoredScreen ?? "home";
  facts.homeCounts = await page.locator(".entry-stock-counts").innerText();
  await click("last-inventory");
  await waitScreen(page, "target");
  await page.getByTestId("target-card").first().waitFor();
  await sleep(600);
  audits.push(await audit(page, engine, "extras", "reuse-target", ".entry-stock-badge"));
  facts.reuseBadges = await page.locator(".entry-stock-badge").allInnerTexts();
  const ready = page.getByTestId("target-card").filter({ hasText: "能拼！" });
  const pick = (await ready.count()) ? ready.first() : page.getByTestId("target-card").first();
  facts.reusePicked = (await pick.innerText()).replace(/\s+/g, " ");
  await click(pick, "能拼的卡");
  if (await page.getByTestId("target-variants").isVisible({ timeout: 1200 }).catch(() => false)) await click(page.getByTestId("target-variant").first());
  await waitScreen(page, "results");
  await page.getByTestId("target-result").waitFor();
  audits.push(await audit(page, engine, "extras", "reuse-results", '[data-testid="target-action"]'));
  facts.reuseResult = await resultSummary(page);
  facts.reuseSkippedPhoto = true;

  // My parts
  await openHome(page, `${base}/?mock=1`);
  await click("nav-inventory");
  await waitScreen(page, "inventory");
  audits.push(await audit(page, engine, "extras", "inventory", '[data-testid="inventory-photo"]'));
  const readyBefore = await page.getByTestId("inventory-tab-ready").innerText();
  await click("inventory-add");
  await page.getByTestId("add-sheet").waitFor();
  audits.push(await audit(page, engine, "extras", "inventory-add", '[data-testid="add-confirm"]'));
  await click(page.locator('[data-testid^="pick-"]').first(), "选形状");
  await click("add-confirm");
  await page.getByTestId("add-sheet").waitFor({ state: "detached" });
  const readyAfter = await page.getByTestId("inventory-tab-ready").innerText();
  facts.manualAdd = { before: readyBefore.replace(/\s+/g, " "), after: readyAfter.replace(/\s+/g, " ") };
  await click("inventory-tab-missing");
  const pendingRows = await page.getByTestId("inventory-detection").count();
  if (pendingRows) {
    await click(page.getByTestId("inventory-detection").first(), "待确认件");
    await sleep(500);
    audits.push(await audit(page, engine, "extras", "inventory-edit", '[data-testid="edit-save"]'));
    await click("sheet-close");
  }
  facts.pendingRows = pendingRows;

  // My works
  await click("nav-works");
  await waitScreen(page, "works");
  audits.push(await audit(page, engine, "extras", "works", ".work-card"));
  facts.works = await page.locator(".work-card").count();
  if (facts.works) {
    await click(page.locator(".work-card").first(), "作品卡");
    await waitScreen(page, "detail");
    facts.workOpens = "detail";
    await click("back");
    await waitScreen(page, "works");
  }

  // Settings and clearing
  await click("nav-home");
  await waitScreen(page, "home");
  await click("settings");
  await waitScreen(page, "settings");
  await page.screenshot({ path: path.join(out, `${engine}-extras-settings-full.png`), fullPage: true, animations: "disabled" });
  audits.push(await audit(page, engine, "extras", "settings", '[data-testid="clear-data"]'));
  facts.settingsText = (await page.locator("main").innerText()).replace(/\n+/g, " | ");
  facts.footer = await page.locator("footer.footer").allInnerTexts();
  const toggle = page.getByRole("switch");
  facts.statsDefault = await toggle.getAttribute("aria-checked");
  const storage = () => page.evaluate(async () => {
    const keys = await new Promise(resolve => {
      const req = indexedDB.open("pinsha", 1);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("kv")) { db.close(); return resolve([]); }
        const r = db.transaction("kv").objectStore("kv").getAllKeys();
        r.onsuccess = () => { db.close(); resolve(r.result.map(String)); };
        r.onerror = () => { db.close(); resolve(["<error>"]); };
      };
      req.onerror = () => resolve(["<open error>"]);
    });
    const dbs = indexedDB.databases ? (await indexedDB.databases()).map(d => d.name) : null;
    return { localStorage: Object.keys(localStorage), sessionStorage: Object.keys(sessionStorage), idbKeys: keys, databases: dbs };
  });
  facts.storageBefore = await storage();
  await click("clear-data");
  await page.getByTestId("clear-confirm").waitFor();
  audits.push(await audit(page, engine, "extras", "clear-confirm", null));
  await click(page.getByTestId("clear-confirm").getByRole("button", { name: "确认清除" }), "确认清除");
  await page.getByTestId("clear-confirm").waitFor({ state: "detached" });
  await sleep(800);
  facts.screenAfterClear = await screenOf(page);
  facts.storageAfterClear = await storage();
  facts.reopenAfterClear = await openHome(page, `${base}/?mock=1`);
  facts.homeAfterClear = await page.locator(".entry-stock-counts").innerText();
  facts.lastInventoryAfterClear = await page.getByTestId("last-inventory").count();
  facts.storageAfterReload = await storage();
  facts.clicks = counter.clicks;
  return facts;
}

async function browseFlow(browser, engine) {
  const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, locale: "zh-CN", serviceWorkers: "block" });
  let page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [], requests = [], audits = [];
  await guard(page, errors, requests);
  const counter = { clicks: 0, log: [] };
  const click = makeClicker(page, counter);
  click.counter = counter;
  const url = `${base}/?mock=real01`;
  await page.goto(url);
  await waitScreen(page, "home");
  await click("entry-browse", "随便看看");
  await waitScreen(page, "photo-guide");
  const consentShown = await upload(page, click);
  await page.getByTestId("photo-consent").waitFor({ state: "detached" }).catch(() => {});
  await waitScreen(page, "results", 30000);
  await page.getByTestId("result-list").waitFor();
  await sleep(800);
  audits.push(await audit(page, engine, "browse", "results", '[data-testid="plan-card"]'));
  const results = await resultSummary(page);
  // refresh on results keeps the inventory
  await page.reload();
  await waitScreen(page, "results");
  await page.getByTestId("summary").waitFor();
  const afterReload = await resultSummary(page);
  await click("organize-inventory");
  await waitScreen(page, "inventory");
  audits.push(await audit(page, engine, "browse", "inventory-pending", '[data-testid="inventory-detection"]'));
  const tabs = await page.locator(".rv-stock-tabs").innerText();
  await page.goBack();
  await waitScreen(page, "results");
  const card = page.getByTestId("plan-card").first();
  await card.waitFor();
  const cardText = (await card.innerText()).replace(/\s+/g, " ");
  const clicksBeforeCard = counter.clicks;
  await click(card, "推荐卡");
  const built = await buildThrough(page, engine, "browse", click, audits, {});
  return { result: { engine, flow: "browse", consentShown, results, afterReload, tabs: tabs.replace(/\s+/g, " "), firstCard: cardText,
    clicksToFirstCard: clicksBeforeCard + 1, steps: built.total, partsPerStep: built.partsPerStep, detail: built.detailFacts,
    totalClicks: counter.clicks, errors, recognitionRequests: requests.length, audits }, context };
}

async function runMock() {
  const report = [];
  for (const engine of ["chromium", "webkit"]) {
    const browser = await launch(engine);
    try {
      const toy = await targetFlow(browser, engine, "toy", "reload");
      const audits = [];
      const extraFacts = await extras(toy.context, toy.page, engine, audits);
      report.push(toy.result, { engine, flow: "extras", facts: extraFacts, audits });
      await toy.context.close();
      const baseFlow = await targetFlow(browser, engine, "base", "leave");
      report.push(baseFlow.result);
      await baseFlow.context.close();
      const box = await targetFlow(browser, engine, "box");
      report.push(box.result);
      await box.context.close();
      const browse = await browseFlow(browser, engine);
      report.push(browse.result);
      await browse.context.close();
      console.log(engine, "mock flows done");
    } finally { await browser.close(); }
  }
  for (const r of report) if (r.recognitionRequests !== undefined) assert.equal(r.recognitionRequests, 0, "mock flows never call the recogniser");
  await writeFile(path.join(out, "mock-flows.json"), JSON.stringify({ restored, report }, null, 2) + "\n");
}

async function runReal() {
  // Three serial requests, one per bundled sample, each with a category target picked by normal clicks.
  const browser = await launch("chromium");
  const runs = [];
  const plan = [["1", "toy"], ["2", "base"], ["3", "box"]];
  let sent = 0;
  try {
    for (const [sample, category] of plan) {
      const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, locale: "zh-CN", serviceWorkers: "block" });
      const page = await context.newPage();
      page.setDefaultTimeout(30000);
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      let response = null, upstreamMs = null;
      await page.route("**/recognize", async route => {
        sent++;
        assert.ok(sent <= 3, "at most three real recognitions");
        const t0 = Date.now();
        const upstream = await route.fetch({ timeout: 300000 });
        upstreamMs = Date.now() - t0;
        response = await upstream.json();
        await route.fulfill({ status: upstream.status(), json: response, headers: { "access-control-allow-origin": "*" } });
      });
      const counter = { clicks: 0, log: [] };
      const click = makeClicker(page, counter);
      await page.goto(base + "/");
      await waitScreen(page, "home");
      await click(`entry-${category}`);
      await waitScreen(page, "target");
      await click("target-any", "任意一个");
      await waitScreen(page, "photo-guide");
      const t0 = Date.now();
      await click(`sample-${sample}`, `示例 ${sample}`);
      await waitScreen(page, "results", 300000);
      await page.getByTestId("target-result").waitFor({ timeout: 60000 });
      const seconds = (Date.now() - t0) / 1000;
      await sleep(1200);
      const audits = [await audit(page, "chromium", `real-${sample}`, "results", '[data-testid="target-action"]')];
      const before = await resultSummary(page);
      const dets = response?.detections ?? [];
      const counts = {
        detections: dets.length,
        confident: dets.filter(d => !d.uncertain && d.part !== "other").length,
        uncertain: dets.filter(d => d.uncertain && d.part !== "other").length,
        other: dets.filter(d => d.part === "other").length,
        backgroundRisk: dets.filter(d => d.background_risk === true).length,
        crowded: response?.crowded, quality: response?.quality ?? null, qualityReasons: response?.quality_reasons ?? null,
        timings: response?.timings ?? null, version: response?.version ?? null, image: response?.image ?? null,
      };
      const review = await resolveTarget(page, click, 120, `chromium-real-${sample}-confirm-sheet.png`);
      const after = await resultSummary(page);
      audits.push(await audit(page, "chromium", `real-${sample}`, "results-after-confirm", '[data-testid="target-action"]'));
      // Photo find on the first build step, for a visual hit check.
      await click("target-action", "开始拼/查看图纸");
      await waitScreen(page, "detail");
      await sleep(600);
      audits.push(await audit(page, "chromium", `real-${sample}`, "detail", '[data-testid="start-build"]'));
      await click("start-build");
      await waitScreen(page, "build");
      const finds = [];
      const parts = await page.getByTestId("step-part").count();
      for (let i = 0; i < Math.min(parts, 3); i++) {
        const label = await page.getByTestId("step-part").nth(i).getAttribute("aria-label");
        await page.getByTestId("step-part").nth(i).click();
        await page.getByTestId("photo-find").waitFor();
        await sleep(900);
        const file = `chromium-real-${sample}-find-${i + 1}.png`;
        await page.screenshot({ path: path.join(out, file), animations: "disabled" });
        const note = await page.locator(".kit-find-note").allInnerTexts();
        finds.push({ part: label, file, notes: note });
        await page.getByTestId("sheet-close").click();
        await page.getByTestId("photo-find").waitFor({ state: "detached" });
      }
      runs.push({ sample, category, secondsClickToResults: seconds, upstreamMs, counts, before, review, after, finds, errors, audits, clicks: counter.log });
      console.log(JSON.stringify({ sample, category, seconds, counts: { ...counts, timings: undefined }, before: before.target, review, after: after.target }));
      await context.close();
    }
  } finally { await browser.close(); }
  await writeFile(path.join(out, "real-recognition.json"), JSON.stringify({ requestsSent: sent, runs }, null, 2) + "\n");
}

async function runFps() {
  // Rotate the largest toy reachable through "用上次的零件" for 3 s and count frames with WebGL draws.
  const results = [];
  for (const engine of ["chromium", "webkit"]) {
    const browser = await launch(engine);
    const context = await browser.newContext({ viewport, isMobile: false, hasTouch: false, locale: "zh-CN", serviceWorkers: "block" });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    await page.route("**/recognize", route => route.abort());
    await page.addInitScript(() => {
      const m = window.fpsProbe = { frames: 0, counting: false, last: null };
      const drawn = new WeakSet();
      for (const ctor of [window.WebGL2RenderingContext, window.WebGLRenderingContext].filter(Boolean)) {
        for (const method of ["clear", "drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"]) {
          const original = ctor.prototype[method];
          if (!original) continue;
          ctor.prototype[method] = function (...args) {
            if (this.canvas.parentElement?.dataset.testid === "build-viewer" && m.counting) {
              if (method === "clear") drawn.delete(this);
              else if (!drawn.has(this)) { drawn.add(this); m.frames++; }
            }
            return original.apply(this, args);
          };
        }
      }
    });
    const click = makeClicker(page, { clicks: 0, log: [] });
    try {
      await page.goto(`${base}/?mock=1`);
      await waitScreen(page, "home");
      await click("entry-toy");
      await click(page.getByTestId("target-card").first());
      if (await page.getByTestId("target-variants").isVisible({ timeout: 1200 }).catch(() => false)) await click(page.getByTestId("target-variant").first());
      await waitScreen(page, "photo-guide");
      await upload(page, click);
      await waitScreen(page, "results", 30000);
      await openHome(page, `${base}/?mock=1`);
      await click("last-inventory");
      await waitScreen(page, "target");
      await click(page.locator(".entry-groups button", { hasText: "建筑" }));
      const castle = page.getByTestId("target-card").filter({ hasText: "城堡大门" });
      await click(castle);
      await waitScreen(page, "results");
      await page.getByTestId("target-result").waitFor();
      await resolveTarget(page, click);
      await click("target-action");
      await waitScreen(page, "detail");
      const tags = await page.locator(".kit-tags").innerText();
      await click("start-build");
      await waitScreen(page, "build");
      // jump to the last step with ordinary taps so every piece is on screen
      const total = Number((await page.getByTestId("progress").innerText()).match(/共\s*(\d+)\s*步/)[1]);
      for (let s = 1; s < total; s++) {
        await click("next-step");
        await page.getByTestId("progress").filter({ hasText: `第 ${s + 1} 步` }).waitFor();
      }
      await sleep(2500);
      const box = await page.getByTestId("build-viewer").boundingBox();
      const x = box.x + box.width * 0.3, y = box.y + box.height * 0.5;
      const cpu = Number(process.env.FPS_CPU ?? 1);
      if (engine === "chromium" && cpu > 1) await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: cpu });
      await page.evaluate(() => { window.fpsProbe.frames = 0; window.fpsProbe.counting = true; });
      const t0 = Date.now();
      await page.mouse.move(x, y);
      await page.mouse.down();
      let i = 0;
      while (Date.now() - t0 < 3000) { i++; await page.mouse.move(x + (i % 60) * 2, y + Math.sin(i / 8) * 10); await sleep(8); }
      await page.mouse.up();
      const ms = Date.now() - t0;
      const frames = await page.evaluate(() => { window.fpsProbe.counting = false; return window.fpsProbe.frames; });
      await page.screenshot({ path: path.join(out, `${engine}-fps-castle-gate-build.png`) });
      results.push({ engine, cpuSlowdown: engine === "chromium" ? Number(process.env.FPS_CPU ?? 1) : 1, model: "城堡大门", tags: tags.replace(/\s+/g, " "), steps: total, dragMs: ms, framesWithDraws: frames, fps: +(frames / (ms / 1000)).toFixed(1), moves: i,
        renderer: engine === "chromium" ? "headless Chrome (default GL)" : "Playwright WebKit" });
      console.log(JSON.stringify(results.at(-1)));
    } finally { await browser.close(); }
  }
  await writeFile(path.join(out, process.env.FPS_CPU ? `fps-cpu${process.env.FPS_CPU}.json` : "fps.json"), JSON.stringify(results, null, 2) + "\n");
}

try {
  if (mode === "mock") await runMock();
  else if (mode === "real") await runReal();
  else if (mode === "fps") await runFps();
  else throw new Error("mode: mock | real | fps");
} finally {
  await new Promise(resolve => server.httpServer.close(resolve));
}
