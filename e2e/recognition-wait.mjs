// node e2e/recognition-wait.mjs [production build]. Uses real elapsed time; all recognition POSTs are intercepted.
import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { expect } from "@playwright/test";
import { observeRecognitionUploads } from "./recognition-upload.mjs";
import { serveBuild, softwareArgs } from "./ui-browser.mjs";

const dir = path.resolve(process.env.UI_EVIDENCE_DIR ?? "evidence/ui/v10-u6", "recognition");
await mkdir(dir, { recursive: true });
const site = await serveBuild(process.argv[2] ?? "web/dist");
const tip = "铺一张白纸或纯色布，把零件摊开一点再拍。";
const busy = "电脑正在忙，可能要两分钟";
const ms = start => Math.round(performance.now() - start);
const payload = {
  image: {width: 1600, height: 1000}, detections: [], crowded: true,
  quality: "low", quality_reasons: ["small_studs", "dense_pile", "low_resolution"],
};

async function proceduralPhoto(page) {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1600; canvas.height = 1000;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#f5f0df"; ctx.fillRect(0, 0, 1600, 1000);
    for (const [x, y, cols, rows, colour] of [
      [270, 210, 4, 2, "#ba5043"], [820, 220, 2, 2, "#dcaa31"],
      [420, 590, 3, 1, "#457d9c"], [920, 560, 2, 2, "#598575"],
    ]) {
      ctx.fillStyle = colour;
      ctx.fillRect(x, y, 84 * cols, 84 * rows);
      for (let row = 0; row < rows; row++)
        for (let col = 0; col < cols; col++) {
          ctx.beginPath(); ctx.arc(x + 42 + 84 * col, y + 42 + 84 * row, 23, 0, Math.PI * 2);
          ctx.strokeStyle = "#ffffff99"; ctx.lineWidth = 4; ctx.stroke();
        }
    }
    return canvas.toDataURL("image/jpeg").split(",")[1];
  });
  return { name: "drawn-bricks.jpg", mimeType: "image/jpeg", buffer: Buffer.from(base64, "base64") };
}

async function exercise(browser, engine, scenario) {
  const context = await browser.newContext({viewport: {width:375, height:667}, hasTouch:true, isMobile:true,
    locale: "zh-CN", reducedMotion:"reduce", bypassCSP:true, serviceWorkers:"block"});
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", e => pageErrors.push(e.message));
  const report = {engine, scenario, interceptedRequests:0};
  const image = await proceduralPhoto(page);
  async function screenshot(name) {
    await page.evaluate(async () => {
      await Promise.all([document.fonts.ready, ...Array.from(document.images, img => img.decode())]);
      await new Promise(requestAnimationFrame);
    });
    await page.screenshot({path:path.join(dir, engine + "-" + name + ".png"), scale:"css"});
  }
  let firstRequest;
  const started = new Promise(resolve => { firstRequest = resolve; });
  let start;
  try {
    await observeRecognitionUploads(page);
    await page.route("**/*", async route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.pathname.endsWith("/recognize")) {
        assert.equal(req.method(), "POST");
        report.interceptedRequests++;
        if (report.interceptedRequests === 1) {
          start = performance.now();
          firstRequest();
        }
        if (scenario === "offline") {
          report.attemptedAddress = url.host + url.pathname;
          return route.abort("connectionrefused");
        }
        if (scenario === "timeout" && report.interceptedRequests === 1) return;
        if (scenario === "slow") {
          // Node timers may wake just under their requested duration. Hold the response for the full 35 s.
          while (performance.now() - start < 35_000) {
            await new Promise(resolve => setTimeout(resolve, Math.ceil(35_000 - (performance.now() - start))));
          }
        }
        report.replyMs = ms(start);
        return route.fulfill({ json: payload, headers:{"Access-Control-Allow-Origin":"*"} });
      }
      if (url.origin !== site.url) {
        pageErrors.push("Unexpected external request " + url.host);
        return route.abort();
      }
      if (/\/samples\/.*\.jpg$/.test(url.pathname)) return route.fulfill({contentType:"image/jpeg", body:image.buffer});
      return route.continue();
    });
    await page.goto(site.url);
    await page.getByTestId("take-photo").click();
    await expect(page.getByText(tip, {exact:true})).toBeVisible();
    if (scenario === "slow") await screenshot("guide");
    await page.getByTestId("pick-photo").click();
    const picker = page.waitForEvent("filechooser");
    await page.getByTestId("agree").click();
    await (await picker).setFiles(image);
    await started;
    const status = page.getByRole("status").filter({hasText:busy});
    const error = page.getByTestId("recognize-error");
    const retry = page.getByRole("button", {name:"重试",exact:true});
    const result = page.getByTestId("result-list");
    if (scenario === "offline") {
      await expect(error).toContainText("连不上识别服务");
      await expect(error).toContainText(report.attemptedAddress);
      await expect(error).toContainText("电脑和手机要在同一个 Wi-Fi，电脑上的服务要开着");
      await expect(retry).toBeInViewport({ratio:1});
      await screenshot("offline");
    } else if (scenario === "slow") {
      await expect(status).toHaveCount(0);
      await expect(status).toBeVisible({timeout:34_500});
      report.busyMs = ms(start);
      assert(report.busyMs >= 29_000 && report.busyMs < 35_000);
      await screenshot("busy");
      await expect(result).toBeVisible({timeout:12_000});
      assert(report.replyMs >= 35_000);
      const notice = page.getByTestId("photo-quality");
      for (const text of ["零件太小", "太密", "分辨率太低", tip]) await expect(notice).toContainText(text);
      await expect(page.getByTestId("quality-retake")).toHaveText("重拍一张");
      await screenshot("low-quality");
    } else {
      await expect(error).toBeVisible({timeout:128_000});
      report.timeoutMs = ms(start);
      assert(report.timeoutMs >= 119_000 && report.timeoutMs < 128_000);
      await expect(error).toContainText("可以稍后重试");
      await expect(error).toContainText("同一张照片");
      await expect(retry).toBeInViewport({ratio:1});
      await screenshot("timeout");
      await retry.click();
      await expect(result).toBeVisible();
      report.uploads = await page.evaluate(() => Promise.all(window.uploads));
      assert.equal(report.uploads.length, 2);
      assert(report.uploads[0].bytes > 2000);
      assert.deepEqual(report.uploads[0], report.uploads[1]);
    }
    assert.equal(report.interceptedRequests, scenario === "timeout" ? 2 : 1);
    assert.deepEqual(pageErrors, []);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    console.log(engine, scenario, report);
    return report;
  } finally { await context.close(); }
}

async function run(engine) {
  const browser = engine === "webkit" ? await webkit.launch() : await chromium.launch({channel:"chrome",args:softwareArgs});
  try {
    const results = await Promise.all(["timeout", "slow", "offline"].map(kind => exercise(browser, engine, kind)));
    await writeFile(path.join(dir, engine + ".json"), JSON.stringify(results, null, 2) + "\n");
  } finally { await browser.close(); }
}
try { await Promise.all(["chromium", "webkit"].map(run)); }
finally { site.close(); }
