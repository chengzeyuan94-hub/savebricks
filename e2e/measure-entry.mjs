// node e2e/measure-entry.mjs [production-directory] [baseline-directory]
// Comparing builds alternates their run order and starts each measurement in a fresh context.
import assert from "node:assert/strict";
import { launchBrowser, phone, serveBuild } from "./ui-browser.mjs";
const current = await serveBuild(process.argv[2] || "web/dist");
const before = process.argv[3] && await serveBuild(process.argv[3]);
const browser = await launchBrowser();
const measurements = [];
async function measure(server, version, trial) {
  const context = await browser.newContext(phone);
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1600000/8, uploadThroughput: 750000/8, connectionType: "cellular4g" });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    // Both versions reach the photo guide on the first tap. U3 requests consent on the explicit camera tap.
    await page.addInitScript(() => {
      window.entryTiming = {};
      document.addEventListener("click", event => {
        if (event.target.closest?.('[data-testid="take-photo"]')) window.entryTiming.lastCameraClickMs = Math.round(performance.now());
      }, true);
      const observe = () => {
        const test = id => document.querySelector('[data-testid="' + id + '"]');
        const time = window.entryTiming;
        if (!time.visibleMs && test("take-photo")?.getClientRects().length && !test("take-photo").disabled)
          time.visibleMs = Math.round(performance.now());
        if (!time.guideMs && test("photo-guide")?.getClientRects().length) time.guideMs = Math.round(performance.now());
        if (test("photo-consent")?.getClientRects().length) time.consentMs = Math.round(performance.now());
        else requestAnimationFrame(observe);
      };
      requestAnimationFrame(observe);
    });
    await page.goto(server.url, { waitUntil: "commit" });
    await page.waitForFunction(() => window.entryTiming.visibleMs);
    const first = await page.evaluate(() => {
      const js = performance.getEntriesByType("resource").filter(r => new URL(r.name).pathname.endsWith(".js"));
      return { jsGzipBytes: js.reduce((sum, r) => sum + r.encodedBodySize, 0), scripts: js.map(r => r.name.split("/").pop()) };
    });
    await page.getByTestId("take-photo").click();
    await page.waitForFunction(() => window.entryTiming.guideMs);
    if (!(await page.getByTestId("photo-consent").isVisible())) await page.getByTestId("photo-guide").getByTestId("take-photo").click();
    await page.waitForFunction(() => window.entryTiming.consentMs);
    const result = { version, trial, ...first, ...await page.evaluate(() => window.entryTiming) };
    result.promptAfterTapMs = result.consentMs - result.lastCameraClickMs;
    measurements.push(result);
    console.log(JSON.stringify(result));
    if (version === "current") assert.ok(first.jsGzipBytes > 0 && first.jsGzipBytes <= 120000);
  } finally { await context.close(); }
}
try {
  for (let trial = 1; trial <= (before ? 5 : 3); trial++) {
    if (before && trial % 2) await measure(before, "baseline", trial);
    await measure(current, "current", trial);
    if (before && !(trial % 2)) await measure(before, "baseline", trial);
  }
  if (before) {
    const median = (version, key) => {
      const values = measurements.filter(row => row.version === version).map(row => row[key]).sort((a,b) => a-b);
      return values[Math.floor(values.length / 2)];
    };
    const medians = Object.fromEntries(["baseline", "current"].map(version => [version, Object.fromEntries(
      ["jsGzipBytes", "visibleMs", "guideMs", "consentMs", "promptAfterTapMs"].map(key => [key, median(version, key)]))]));
    console.log(JSON.stringify({ medians }));
    assert.ok(medians.current.visibleMs <= medians.baseline.visibleMs, "Cold home button regressed");
    assert.ok(medians.current.guideMs <= medians.baseline.guideMs, "Cold first interaction regressed");
    assert.ok(medians.current.consentMs <= medians.baseline.consentMs, "Cold start through the privacy prompt regressed");
  }
} finally {
  await browser.close();
  before?.close();
  current.close();
}
