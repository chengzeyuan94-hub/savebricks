// Exercise normal UI navigation with both offline modes. Only a generated image is photographed.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { webkit } from "playwright";
import { launchBrowser, serveBuild } from "./ui-browser.mjs";
import { observeRecognitionUploads } from "./recognition-upload.mjs";

const out = path.resolve(process.env.UI_EVIDENCE_DIR ?? "evidence/ui/v10-u6/demo");
const site = await serveBuild(process.argv[2] ?? "web/dist");
const viewport = { width: 375, height: 667 };
const notice = "这是演示数据，不是你照片里的零件";
const screens = ["home", "settings", "target", "inventory", "works", "photo-guide", "recognizing", "results", "detail", "build", "done", "plans"];

async function sampleWithoutDemo(browser, engine) {
  // The static harness restricts connections to self. Intercept the production API URL before the network.
  const page = await browser.newPage({ viewport, isMobile: true, hasTouch: true, locale: "zh-CN", bypassCSP: true, serviceWorkers: "block" });
  page.setDefaultTimeout(15000);
  const sample = await readFile("web/public/samples/01.jpg");
  const detections = Array.from({length: 7}, (_, index) => {
    const x = 30 + index * 50;
    return { id: "fresh-" + index, part: "3001", colour: 4, confidence: 0.99, uncertain: false,
      candidates: [{part:"3001",score:0.99}], colour_candidates: [{colour:4,score:0.99}],
      bbox: [x,80,30,30], polygon: [[x,80],[x+30,80],[x+30,110],[x,110]] };
  });
  const sent = [];
  try {
    await observeRecognitionUploads(page);
    await page.route("**/recognize", async route => {
      const req = route.request();
      sent.push({ method: req.method(), path: new URL(req.url()).pathname });
      await route.fulfill({ headers: {"Access-Control-Allow-Origin": "*"}, json: { image: {width:965,height:1024}, crowded:false, detections } });
    });
    await page.goto(site.url);
    assert.equal(new URL(page.url()).search, "");
    await page.getByTestId("sample-1").click();
    const summary = page.getByTestId("summary");
    await summary.waitFor();
    assert.match(await summary.innerText(), /^可用\s*7\s*块$/);
    assert.match(await page.getByTestId("organize-inventory").innerText(), /待确认\s*0\s*块/);
    assert.equal(await page.locator(".demo-banner,.demo-photo-note").count(), 0);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].method, "POST");
    assert.ok(sent[0].path.endsWith("/recognize"));
    const uploads = await page.evaluate(() => Promise.all(window.uploads));
    assert.deepEqual(uploads.map(u => u.sha256), [createHash("sha256").update(sample).digest("hex")], "submitted the selected JPEG");
    return { engine, intercepted:sent, sampleBytesVerified:true, available:detections.length, pending:0, demoNotice:false };
  } finally { await page.close(); }
}

async function exercise(browser, engine, mode) {
  const page = await browser.newPage({ viewport, isMobile: true, hasTouch: true, locale: "zh-CN" });
  page.setDefaultTimeout(15000);
  const id = key => page.getByTestId(key);
  const seen = new Set(), errors = [], requests = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/recognize", route => { requests.push(route.request().url()); return route.abort(); });
  const demo = page.getByRole("complementary", { name: "演示模式" });
  const url = site.url + "/?from=phone&mock=" + mode + "&tag=a&tag=b";
  async function opened(screen) {
    if (process.env.DEBUG_DEMO) console.log(engine, mode, screen);
    await page.waitForFunction(s => document.body.dataset.screen === s, screen);
    assert.equal(await demo.count(), 1);
    assert.equal(await demo.locator("strong").innerText(), "演示模式：照片不会被识别");
    const bounds = await demo.boundingBox();
    assert.equal(bounds.y, 0, "banner at top on " + screen);
    const rect = await demo.getByRole("button", { name: "切换到真实识别" }).boundingBox();
    assert.ok(rect.width >= 48 && rect.height >= 48);
    seen.add(screen);
  }
  try {
    await page.goto(site.url);
    await id("settings").waitFor();
    assert.equal(await demo.count(), 0);
    await page.goto(url);
    await opened("home");
    await id("settings").click();
    await opened("settings");
    await id("back").click();
    await opened("home");
    await id("entry-toy").click();
    await opened("target");
    await id("back").click();
    await opened("home");
    await id("nav-inventory").click();
    await opened("inventory");
    await id("nav-works").click();
    await opened("works");
    await id("nav-home").click();
    await opened("home");

    // Draw a test image in this context. It contains no camera or third-party photo.
    const png = await page.evaluate(() => {
      const image = document.createElement("canvas");
      image.width = 1560; image.height = 1140;
      const g = image.getContext("2d");
      g.fillStyle = "#f5eddb"; g.fillRect(0, 0, image.width, image.height);
      for (const [x, y, colour] of [[220,320,"#cf4231"],[860,630,"#2a699d"]]) {
        g.fillStyle = colour; g.fillRect(x, y, 400, 175);
        for (const dx of [45,225]) g.fillRect(x + dx, y - 28, 125, 30);
      }
      return image.toDataURL("image/png").split(",")[1];
    });
    await id("take-photo").click();
    await opened("photo-guide");
    await id("pick-photo").click();
    const choose = page.waitForEvent("filechooser");
    await id("agree").click();
    await (await choose).setFiles({ name: "synthetic.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
    await opened("recognizing");
    assert.ok(await page.getByText(notice, { exact: true }).isVisible());
    if (mode === "1") await page.screenshot({ path: path.join(out, engine + "-scan.png") });
    await opened("results");
    assert.ok(await page.getByText(notice, { exact: true }).isVisible());
    const card = id("plan-card").first();
    await card.waitFor();
    if (mode === "1") {
      await card.locator("img").first().evaluate(image => image.decode());
      await page.screenshot({ path: path.join(out, engine + "-results.png"), animations: "disabled" });
    }
    await page.evaluate(() => window.scrollTo(0, 300));
    assert.ok(await page.evaluate(() => window.scrollY > 0));
    await opened("results");
    await card.click();
    await opened("detail");
    await id("start-build").click();
    await opened("build");
    assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), viewport.height);
    assert.ok((await id("next-step").boundingBox()).y + (await id("next-step").boundingBox()).height <= viewport.height);
    const total = Number((await id("progress").innerText()).match(/共\s*(\d+)\s*步/)[1]);
    for (let i = 0; i < total; i++) {
      await id("next-step").click();
      if (i + 1 < total) await page.getByText("第 " + (i + 2) + " 步", { exact: false }).first().waitFor();
    }
    await opened("done");
    await id("again").click();
    await id("again-keep").click();
    await opened("plans");
    assert.deepEqual([...seen].sort(), [...screens].sort());
    await id("back").click();
    await opened("results");
    const documentToken = await page.evaluate(() => window.demoModeTestToken = performance.timeOrigin);
    await Promise.all([
      page.waitForNavigation(),
      demo.getByRole("button", { name: "切换到真实识别" }).click(),
    ]);
    await page.waitForFunction(() => document.body.dataset.screen === "results");
    assert.equal(await page.evaluate(() => window.demoModeTestToken), undefined, String(documentToken));
    const switched = new URL(page.url());
    assert.equal(switched.searchParams.has("mock"), false);
    assert.equal(switched.searchParams.get("from"), "phone");
    assert.deepEqual(switched.searchParams.getAll("tag"), ["a", "b"]);
    assert.equal(switched.hash, "#results");
    assert.equal(await demo.count(), 0);
    assert.ok(await page.getByText(notice, {exact:true}).isVisible(), "persisted mock output still identifies its source");
    await page.goto(url + "#photo-guide");
    await opened("photo-guide");
    await id("sample-1").click();
    await opened("recognizing");
    assert.equal(await page.getByText(notice, {exact:true}).count(), 0);
    await opened("results");
    assert.equal(await page.getByText(notice, {exact:true}).count(), 0);
    await demo.getByRole("button", { name: "切换到真实识别" }).click();
    await page.getByText("这份库存含有上次演示的零件").waitFor();
    assert.equal(await demo.count(), 0);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    return { engine, mode, viewport, screens: [...seen], personalUploadNotice: ["recognizing", "results"], sampleMislabelled: false,
      retainedDemoProvenance: true, switched: switched.search + switched.hash, recognitionRequests: requests.length };
  } finally {
    await page.close();
  }
}
try {
  await mkdir(out, { recursive:true });
  const results = [];
  const realModeSamples = [];
  for (const engine of ["chromium", "webkit"]) {
    const browser = engine === "webkit" ? await webkit.launch() : await launchBrowser();
    try {
      realModeSamples.push(await sampleWithoutDemo(browser, engine));
      for (const mode of ["1", "real01"]) {
        results.push(await exercise(browser, engine, mode));
        console.log(engine, mode, "all routes verified");
      }
    } finally { await browser.close(); }
  }
  await writeFile(path.join(out, "checks.json"), JSON.stringify(results, null, 2) + "\n");
  await writeFile(path.join(out, "sample-no-parameters.json"), JSON.stringify(realModeSamples, null, 2) + "\n");
} finally { site.close(); }
