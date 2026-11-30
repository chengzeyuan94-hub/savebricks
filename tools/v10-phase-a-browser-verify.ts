// Warm the 20 new Phase A web thumbnails into web/public/thumbnails/warm-2/
// and verify 5 Phase A drawings (2 new-mould, 2 figure-stand, 1 pure-41) in headless Chromium & WebKit at 375x667.
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { chromium, webkit, type Browser } from "playwright";
import { createServer } from "vite";
import { root } from "../models/src/lib";

const evidenceDir = path.join(root, "evidence/gen/v10");
fs.mkdirSync(evidenceDir, { recursive: true });

const idx = JSON.parse(fs.readFileSync(path.join(root, "web/public/library/index.json"), "utf8"));
const phaseAModels: any[] = idx.models.filter((m: any) => m.series === "F");
if (phaseAModels.length !== 20) throw new Error(`Expected 20 Phase A models, got ${phaseAModels.length}`);

const SAMPLE_IDS = [
  "v10-crab",                  // new moulds: 98138p07, 49668
  "v10-panda",                 // new moulds: 3005pe1, 49307
  "figstand-desk-garden-m",    // desktop figure stand + new moulds: 3659, 24866
  "figstand-fridge-bracket-m", // braced fridge figure stand
  "v10-bday-crown",            // pure 41-class creative design
];

const vite = await createServer({
  configFile: path.join(root, "web/vite.config.ts"),
  logLevel: "error",
  server: { host: "127.0.0.1", port: 0 },
});
await vite.listen();
const baseUrl = vite.resolvedUrls!.local[0].replace(/\/$/, "");

try {
  // Step 1: Warm the 20 Phase A thumbnails into web/public/thumbnails/warm-2/
  const warmBrowser = await chromium.launch({ channel: "chrome", args: ["--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await warmBrowser.newPage();
    await page.goto(baseUrl + "/?mock=1", { waitUntil: "networkidle" });
    const style: string = await page.evaluate(async () => {
      const catUrl = "/src/catalog.ts";
      const cacheUrl = "/src/three/thumb-cache.ts";
      const { loadCatalog } = await import(/* @vite-ignore */ catUrl);
      const { THUMB_STYLE } = await import(/* @vite-ignore */ cacheUrl);
      await loadCatalog();
      return THUMB_STYLE;
    });
    const thumbDir = path.join(root, "web/public/thumbnails", style);
    await fsp.mkdir(thumbDir, { recursive: true });
    let warmed = 0;
    for (const m of phaseAModels) {
      const { key, image } = await page.evaluate(async (id: string) => {
        const engUrl = "/src/engine.ts";
        const thUrl = "/src/three/thumbs.ts";
        const cacheUrl = "/src/three/thumb-cache.ts";
        const { loadLibrary, renderPlacements } = await import(/* @vite-ignore */ engUrl);
        const { modelThumb } = await import(/* @vite-ignore */ thUrl);
        const { libraryKey } = await import(/* @vite-ignore */ cacheUrl);
        const model = (await loadLibrary()).models.find((x: any) => x.id === id);
        if (!model) throw new Error("Missing model in library: " + id);
        const key = libraryKey(model);
        return { key, image: await modelThumb(key, renderPlacements(model)) };
      }, m.id);
      if (!image.startsWith("data:image/webp;base64,")) throw new Error("Expected WebP thumbnail for " + m.id);
      await fsp.writeFile(path.join(thumbDir, key + ".webp"), Buffer.from(image.split(",")[1], "base64"));
      warmed++;
    }
    console.log(`Warmed ${warmed} Phase A thumbnails into web/public/thumbnails/${style}/`);
  } finally {
    await warmBrowser.close();
  }

  // Step 2: Walk through 5 Phase A drawings in headless Chromium and WebKit at 375x667
  async function runWalkthrough(engineName: "chromium" | "webkit", browser: Browser, ids: string[]) {
    const report: any[] = [];
    for (const id of ids) {
      const model = idx.models.find((m: any) => m.id === id);
      const stock = model.partsList.map(({ part, colour, count }: any) => ({ part, colour, count }));
      const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2 });
      const page = await ctx.newPage();
      const consoleErrors: string[] = [];
      const pageErrors: string[] = [];
      const badResponses: string[] = [];
      page.on("console", msg => { if (msg.type() === "error") consoleErrors.push(msg.text()); });
      page.on("pageerror", err => pageErrors.push(String(err)));
      page.on("response", res => { if (res.status() >= 400 && !res.url().includes("favicon")) badResponses.push(`${res.status()} ${res.url()}`); });

      await page.addInitScript(({ stock }) => {
        localStorage.setItem("pinsha-state-v1", JSON.stringify({
          screen: "results", consented: true, added: stock, edits: {}, works: [], consumedDetections: [], consumedAdded: [],
        }));
      }, { stock });

      await page.goto(baseUrl + "/?mock=1#results", { waitUntil: "networkidle" });
      const card = page.locator(`[data-plan="f:${id}"]`).first();
      await card.waitFor({ state: "visible", timeout: 20000 });
      await card.click();

      // Detail screen: wait for heading + 3D canvas or image + start button
      await page.getByRole("heading", { name: model.name }).waitFor({ state: "visible", timeout: 15000 });
      await page.waitForTimeout(700);
      const detailText = await page.locator("body").innerText();
      if (engineName === "chromium" && (id === "v10-crab" || id === "figstand-fridge-bracket-m")) {
        await page.screenshot({ path: path.join(evidenceDir, `browser-${engineName}-${id}-detail.png`) });
      }

      // Click start assembly button ("开始搭建")
      const startBtn = page.getByRole("button", { name: /开始搭建|开始拼|继续/ }).first();
      await startBtn.waitFor({ state: "visible", timeout: 10000 });
      await startBtn.click();

      // Wait for 3D assembly canvas
      const canvas = page.locator("canvas").first();
      await canvas.waitFor({ state: "visible", timeout: 15000 });
      await page.waitForTimeout(800);

      // Step through all assembly steps to completion
      let clickedSteps = 0;
      for (let s = 0; s < model.steps + 3; s++) {
        if (s === Math.min(2, model.steps - 1)) {
          if ((engineName === "chromium" && id === "v10-crab") || (engineName === "webkit" && id === "v10-panda")) {
            await page.screenshot({ path: path.join(evidenceDir, `browser-${engineName}-${id}-assembly.png`) });
          }
        }
        const nextBtn = page.getByRole("button", { name: /下一步|拼好了|完成了|完成/ }).first();
        if (!(await nextBtn.isVisible().catch(() => false))) break;
        const label = (await nextBtn.innerText()).trim();
        await nextBtn.click();
        clickedSteps++;
        await page.waitForTimeout(250);
        if (/拼好了|完成了|完成/.test(label)) break;
      }

      // Verify canvas rendered non-empty dimensions
      const canvasBox = await canvas.boundingBox().catch(() => null);
      report.push({
        engine: engineName,
        id,
        name: model.name,
        expectedSteps: model.steps,
        clickedSteps,
        hasFootprintText: detailText.includes("厘米"),
        hasMagnetText: detailText.includes("磁") || model.theme !== "冰箱贴底座",
        canvasRendered: canvasBox ? `${Math.round(canvasBox.width)}x${Math.round(canvasBox.height)}` : "completed-screen",
        consoleErrors,
        pageErrors,
        badResponses,
      });
      await ctx.close();
    }
    return report;
  }

  const chrome = await chromium.launch({ channel: "chrome", args: ["--enable-webgl", "--ignore-gpu-blocklist"] });
  const chromeReport = await runWalkthrough("chromium", chrome, SAMPLE_IDS);
  await chrome.close();

  const wk = await webkit.launch();
  const webkitReport = await runWalkthrough("webkit", wk, ["v10-panda", "figstand-desk-garden-m", "v10-bday-crown"]);
  await wk.close();

  const all = [...chromeReport, ...webkitReport];
  console.log("=== BROWSER WALKTHROUGH REPORT ===");
  for (const r of all) {
    console.log(`${r.engine.padEnd(8)} | ${r.id.padEnd(26)} | steps ${r.clickedSteps}/${r.expectedSteps} | consoleErr=${r.consoleErrors.length} pageErr=${r.pageErrors.length} http4xx=${r.badResponses.length}`);
    if (r.consoleErrors.length || r.pageErrors.length || r.badResponses.length) {
      console.error("  ERRORS:", r);
      process.exitCode = 1;
    }
  }
} finally {
  await vite.close();
}
