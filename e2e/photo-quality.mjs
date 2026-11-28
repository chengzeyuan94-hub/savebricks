// node e2e/photo-quality.mjs [production directory]
import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { webkit } from "playwright";
import { expect } from "@playwright/test";
import { launchBrowser, serveBuild, uiEvidenceDir } from "./ui-browser.mjs";

const out = path.join(uiEvidenceDir, "photo-quality");
await mkdir(out, { recursive: true });
const site = await serveBuild(process.argv[2] ?? "web/dist");
const report = [];
const part = (id, photoId) => ({
  id, photoId, part: "3004", colour: 4, uncertain: false, confidence: .9,
  bbox: [30, 30, 20, 10], polygon: [], candidates: [], colour_candidates: [],
});
const original = {
  image: { width: 1800, height: 1250 }, crowded: true, quality: "low", quality_reasons: ["dense_pile"],
  photos: [{ id: "earlier", width: 1900, height: 1650 }, { id: "latest", width: 1800, height: 1250 }],
  detections: [part("earlier:d1", "earlier"), part("latest:d2", "latest")],
};

async function run(browser, name) {
  const page = await browser.newPage({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/recognize", route => { errors.push("Real recognition request"); return route.abort(); });
  const el = id => page.getByTestId(id);
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("pinsha-state-v1")));
  const target = name === "webkit" ? { category: "toy", planId: "mini-bench-four" } : undefined;
  try {
    await page.goto(site.url + "/samples/01.jpg");
    const bytes = await page.evaluate(({ original, target }) => {
      localStorage.setItem("pinsha-state-v1", JSON.stringify({
        screen: "results", consented: true, target, recognition: original, photoSize: original.image, works: [],
        edits: { "earlier:d1": { colour: 14 }, "latest:d2": { colour: 2 } },
        added: [{ part: "3001", colour: 4, count: 3 }], consumedDetections: ["earlier:d1", "latest:d2"],
        consumedAdded: [{ part: "3001", colour: 4, count: 1 }],
      }));
      const canvas = document.createElement("canvas"); canvas.width = 1800; canvas.height = 1200;
      return canvas.toDataURL("image/jpeg").split(",")[1];
    }, { original, target });
    const file = { name: "replacement.jpg", mimeType: "image/jpeg", buffer: Buffer.from(bytes, "base64") };
    await page.goto(site.url + "/?mock=1#results");
    const start = await stored();
    await expect(el("photo-quality")).toContainText("零件挤得太密");
    await expect(el("quality-retake")).toHaveText("重拍一张");
    await expect(el("crowded-hint")).toHaveCount(0);
    if (target) await expect(el("target-result")).toBeVisible();
    await el("quality-retake").click();
    await expect(page.getByText("铺一张白纸或纯色布，把零件摊开一点再拍。")).toBeVisible();
    await page.screenshot({ path: path.join(out, "guide-" + name + "-375.png"), scale: "css", animations: "disabled" });
    await page.evaluate(() => history.back());
    await expect(el("photo-quality")).toBeVisible();
    await el("quality-retake").click();
    await el("file-input").setInputFiles(file);
    await page.getByRole("button", {name: "取消识别"}).click();
    await expect(el("photo-quality")).toBeVisible();
    const cancelled = await stored();
    for (const key of ["recognition", "edits", "added", "consumedDetections", "consumedAdded", "target"]) {
      assert.deepEqual(cancelled[key], start[key], key + " changed during cancellation");
    }
    await el("quality-retake").click();
    await el("file-input").setInputFiles(file);
    await expect(el("recognizing")).toBeVisible();
    await expect(el("result-list")).toBeVisible();
    await expect(el("photo-quality")).toHaveCount(0);
    await page.waitForFunction(() => history.state?.route.screen === "results" && history.state.trail.at(-1) === "home");
    await page.reload();
    await expect(el("result-list")).toBeVisible();
    await expect(el("photo-quality")).toHaveCount(0);
    const final = await stored();
    assert.equal(final.recognition.photos.length, 2);
    const [kept, replacement] = final.recognition.photos;
    assert.equal(kept.id, "earlier"); assert.notEqual(replacement.id, "latest");
    assert.deepEqual(final.photoSize, {width: 1800, height: 1200});
    assert.equal(final.recognition.detections.filter(d => d.photoId === kept.id).length, 1);
    assert(final.recognition.detections.some(d => d.photoId === replacement.id));
    assert(!final.recognition.detections.some(d => d.photoId === "latest"));
    assert.deepEqual(final.edits, { "earlier:d1": { colour: 14 } });
    assert.deepEqual(final.consumedDetections, ["earlier:d1"]);
    for (const key of ["added", "consumedAdded", "target"]) assert.deepEqual(final[key], start[key]);
    await page.evaluate(() => history.back());
    await expect(el("nav-home")).toHaveAttribute("aria-current", "page");
    assert.deepEqual(errors, []);
    return { engine: name, targeted: Boolean(target), reason: "dense_pile", guideBackPreserved: true,
      cancelledWithoutChanges: true, replacedOnlyLatest: true, retainedManualStock: true, retainedOlderPhotoEdits: true,
      retainedTarget: true, resultReloaded: true, systemBackFromReplacement: "home", recognitionServiceRequests: 0 };
  } finally { await page.close(); }
}
try {
  for (const name of ["chromium", "webkit"]) {
    const browser = await (name === "webkit" ? webkit.launch() : launchBrowser());
    try { const result = await run(browser, name); report.push(result); console.log(result); }
    finally { await browser.close(); }
  }
  await writeFile(path.join(out, "retake.json"), JSON.stringify(report, null, 2) + "\n");
} finally { site.close(); }
