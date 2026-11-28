// node e2e/route-motion.mjs [production-directory] [baseline-directory]
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { launchBrowser, phone, serveBuild } from "./ui-browser.mjs";

const out = path.resolve("evidence/ui/v10-u3");
await mkdir(out, { recursive: true });
const release = await serveBuild(process.argv[2] || "web/dist");
const baseline = process.argv[3] && await serveBuild(process.argv[3]);
const browser = await launchBrowser();

async function navigation(server, reduced, historical = false) {
  const context = await browser.newContext({ ...phone, reducedMotion: reduced ? "reduce" : "no-preference" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  try {
    await page.addInitScript(() => {
      window.enters = [];
      let previous;
      new MutationObserver(() => {
        const root = document.querySelector(".route-frame");
        if (!root || root === previous) return;
        previous = root;
        const style = getComputedStyle(root);
        window.enters.push({
          page: document.body.dataset.screen, direction: root.dataset.motion,
          animation: style.animationName, duration: style.animationDuration,
          offset: style.getPropertyValue("--route-offset").trim(),
          childrenSliding: [...root.querySelectorAll(".screen > *")].filter(el => getComputedStyle(el).animationName.includes("route-slide")).length,
        });
      }).observe(document, { childList: true, subtree: true });
    });
    let allowModule, sawRequest;
    const held = new Promise(resolve => { allowModule = resolve; });
    const requested = new Promise(resolve => { sawRequest = resolve; });
    await page.route(/\/assets\/Target-[\w-]+\.js$/, async route => { sawRequest(); await held; await route.continue(); });
    await page.goto(server.url, { waitUntil: "domcontentloaded" });
    await page.getByTestId("entry-toy").click();
    await requested;
    await page.waitForTimeout(450);
    const pending = {
      homeStillVisible: await page.getByTestId("entry-toy").isVisible(),
      openingMessage: await page.getByText("正在打开…", { exact: true }).isVisible(),
    };
    allowModule();
    if (historical) {
      await page.getByTestId("target").waitFor();
      return pending;
    }
    assert.deepEqual(pending, { homeStillVisible: true, openingMessage: false });
    await page.getByTestId("target").waitFor();
    await page.getByTestId("back").click();
    await page.getByTestId("nav-inventory").click();
    await page.getByTestId("inventory-tab-ready").waitFor();
    await page.getByTestId("nav-works").click();
    await page.getByRole("heading", { name: /我的作品/ }).waitFor();
    const transitions = await page.evaluate(() => window.enters);
    assert.deepEqual(transitions.map(t => t.direction), ["initial", "forward", "back", "tab", "tab"]);
    for (const t of transitions.slice(1)) {
      if (reduced) {
        assert.equal(t.animation, "none");
        assert.equal(t.childrenSliding, 0);
      } else {
        assert.equal(t.animation, "route-appear");
        assert.equal(t.duration, t.direction === "tab" ? "0.15s" : "0.2s");
        if (t.direction !== "tab") {
          assert.equal(t.offset, t.direction === "forward" ? "12px" : "-12px");
          assert.ok(t.childrenSliding > 0);
        }
      }
    }
    assert.deepEqual(errors, []);
    return { pending, transitions };
  } finally { await context.close(); }
}

async function supersededNavigation() {
  const page = await browser.newPage(phone);
  try {
    let releaseInventory, sawRequest;
    const held = new Promise(resolve => { releaseInventory = resolve; });
    const requested = new Promise(resolve => { sawRequest = resolve; });
    await page.route(/\/assets\/Inventory-[\w-]+\.js$/, async route => { sawRequest(); await held; await route.continue(); });
    await page.goto(release.url);
    await page.getByTestId("nav-inventory").click();
    await requested;
    await page.getByTestId("nav-works").click();
    await page.getByRole("heading", { name: /我的作品/ }).waitFor();
    releaseInventory();
    await page.waitForTimeout(300);
    assert.equal(await page.locator(".main-nav [aria-current=page]").innerText(), "我的作品");
    return "works";
  } finally { await page.close(); }
}

async function holdRequest(page, pattern, matches = () => true) {
  const started = Promise.withResolvers();
  const gate = Promise.withResolvers();
  await page.route(pattern, async route => {
    if (matches(route.request())) {
      started.resolve();
      await gate.promise;
    }
    await route.continue();
  });
  return { started: started.promise, release: gate.resolve };
}

async function latestPhotoOrTab(destination) {
  const page = await browser.newPage(phone);
  const photo = await holdRequest(page, "**/samples/01.jpg", req => req.resourceType() === "fetch");
  const inventory = await holdRequest(page, /\/assets\/Inventory-[\w-]+\.js$/);
  try {
    await page.goto(release.url + "/?mock=1");
    if (destination === "results") {
      await page.getByTestId("nav-inventory").click();
      await inventory.started;
      // Both the old Home and this new photo interaction are still visible.
      await page.getByTestId("sample-1").click();
      await photo.started;
      inventory.release();
      await page.waitForFunction(() => performance.getEntriesByType("resource").some(r => /\/Inventory-[\w-]+\.js$/.test(r.name)));
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      photo.release();
      await page.getByTestId("result-list").waitFor();
      return await page.evaluate(() => document.body.dataset.screen);
    }
    await page.getByTestId("sample-1").click();
    await photo.started;
    await page.getByTestId("nav-inventory").click();
    await inventory.started;
    if (destination === "home") await page.getByTestId("nav-home").click();
    photo.release();
    // Busy resets after the original photo's decode callback has run.
    await page.waitForFunction(() => !document.querySelector('[data-testid="sample-1"]')?.disabled);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("pinsha-state-v1")).screen), destination);
    inventory.release();
    await page.waitForFunction(screen => document.body.dataset.screen === screen, destination);
    return destination;
  } finally { photo.release(); inventory.release(); await page.close(); }
}

async function supersededFromResults() {
  const page = await browser.newPage(phone);
  const inventory = await holdRequest(page, /\/assets\/Inventory-[\w-]+\.js$/);
  try {
    const library = JSON.parse(await readFile("web/public/library/index.json", "utf8"));
    const duck = library.models.find(m => m.id === "duck-small");
    await page.addInitScript(model => localStorage.setItem("pinsha-state-v1", JSON.stringify({
      screen: "results", target: { category: "toy", planId: model.id }, added: model.partsList,
    })), duck);
    await page.goto(release.url);
    await page.getByTestId("target-action").waitFor();
    await page.getByRole("button", { name: "我的零件", exact: true }).click();
    await inventory.started;
    await page.getByTestId("target-action").click();
    await page.getByTestId("start-build").waitFor();
    inventory.release();
    await page.getByTestId("back").click();
    await page.getByTestId("target-action").waitFor();
    return await page.evaluate(() => document.body.dataset.screen);
  } finally { inventory.release(); await page.close(); }
}

async function slowPhotoCleanup() {
  const page = await browser.newPage(phone);
  const result = await holdRequest(page, /\/assets\/Results-[\w-]+\.js$/);
  try {
    await page.addInitScript(() => {
      localStorage.setItem("pinsha-state-v1", JSON.stringify({
        screen: "home", consented: true,
        recognition: { image: { width: 10, height: 10 }, photos: [{ id: "previous", width: 10, height: 10 }], detections: [] },
      }));
      const remove = IDBObjectStore.prototype.delete;
      IDBObjectStore.prototype.delete = function (key) {
        if (key === "photo:previous") {
          // Hold the old blob's completion notification. The real IndexedDB
          // deletion runs; the recognition result has already been committed.
          const transaction = this.transaction;
          Object.defineProperty(transaction, "oncomplete", { set(callback) {
            transaction.addEventListener("complete", event => { window.finishCleanup = () => callback(event); });
          } });
        }
        return remove.call(this, key);
      };
    });
    await page.goto(release.url + "/?mock=1");
    await page.getByTestId("sample-1").click();
    await result.started;
    await page.waitForFunction(() => window.finishCleanup);
    // Allow the visible, old scanner to update its elapsed-seconds state.
    await page.waitForTimeout(1600);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("pinsha-state-v1")).screen), "results");
    await page.evaluate(() => window.finishCleanup());
    result.release();
    await page.getByTestId("result-list").waitFor();
    return await page.evaluate(() => document.body.dataset.screen);
  } finally { result.release(); await page.close(); }
}

async function cancelledScan() {
  const page = await browser.newPage(phone);
  const replay = await holdRequest(page, /\/assets\/recognize-01-r1-[\w-]+\.js$/);
  try {
    await page.goto(release.url + "/?mock=real01");
    await page.getByTestId("sample-1").click();
    await replay.started;
    await page.getByRole("button", { name: "取消识别" }).click();
    await page.getByTestId("entry-toy").waitFor();
    replay.release();
    await page.waitForFunction(() => performance.getEntriesByType("resource").some(r => /\/recognize-01-r1-[\w-]+\.js$/.test(r.name)));
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("pinsha-state-v1")));
    assert.equal(stored.recognition, undefined);
    assert.equal(stored.screen, "home");
    return stored.screen;
  } finally { replay.release(); await page.close(); }
}

async function idleModules() {
  const page = await browser.newPage(phone);
  const scripts = [];
  page.on("request", req => { if (req.resourceType() === "script") scripts.push(new URL(req.url()).pathname.split("/").pop()); });
  try {
    await page.goto(release.url);
    await page.waitForFunction(() => performance.getEntriesByType("resource").some(r => /\/Assembly-[\w-]+\.js$/.test(r.name)), undefined, { timeout: 15000 });
    const names = ["Target", "Results", "Plans", "Inventory", "Assembly"];
    assert.ok(names.every(name => scripts.some(file => file.startsWith(name + "-"))));
    const heavy = scripts.filter(file => /^(meshes|Viewer3D|thumbs)-/.test(file));
    assert.deepEqual(heavy, []);
    return { warmed: names, rendererScripts: heavy };
  } finally { await page.close(); }
}
try {
  const results = {
    baselinePending: baseline && await navigation(baseline, false, true),
    normalMotion: await navigation(release, false), reducedMotion: await navigation(release, true),
    lastTabAfterSlowResponse: await supersededNavigation(), idleHome: await idleModules(),
    oldPhotoAfterLeavingHome: await latestPhotoOrTab("inventory"),
    oldPhotoAfterReturningHome: await latestPhotoOrTab("home"),
    newPhotoDuringPendingTab: await latestPhotoOrTab("results"),
    detailBackAfterInterruptedNavigation: await supersededFromResults(),
    completedScanWhileOldPhotoDeletes: await slowPhotoCleanup(), lateReplayAfterCancel: await cancelledScan(),
  };
  await writeFile(path.join(out, "navigation.json"), JSON.stringify(results, null, 2) + "\n");
  console.log("Navigation, reduced motion, stale response and idle imports passed.");
} finally {
  await browser.close(); release.close(); baseline?.close();
}
