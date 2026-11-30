// Phase C thumbnail warming + Chromium & WebKit 375x667 spot-check walkthrough
// 1. Warms warm-2 WebP thumbnails for ALL 272 current library models (exact libraryKey hashes, zero orphans)
// 2. Spot-checks 6 Phase C reworked/redesigned models across headless Chromium & WebKit at 375x667
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { chromium, webkit, type Browser } from "playwright";
import { createServer } from "vite";
import { root } from "../models/src/lib";

const evidenceDir = path.join(root, "evidence/gen/v10");
fs.mkdirSync(evidenceDir, { recursive: true });

const idx = JSON.parse(fs.readFileSync(path.join(root, "web/public/library/index.json"), "utf8"));
const allModels: any[] = idx.models;
const seriesF = allModels.filter((m: any) => m.series === "F");
console.log(`Library total: ${allModels.length} (Series F: ${seriesF.length})`);

const SAMPLE_IDS = [
  "figstand-fridge-arch-m",     // redesigned fridge stand + 3659 arch
  "figstand-fridge-balcony-m",  // redesigned fridge stand + 24866 flower
  "v10-alarm-clock",            // Phase C reworked + 30367 dome bells
  "v10-teddy-bear",             // Phase C reworked + 3005pe1 printed eyes
  "v10-camera",                 // Phase C renamed + redesigned retro camera
  "v10-treasure-chest",         // Phase C reworked treasure chest
];

const vite = await createServer({
  configFile: path.join(root, "web/vite.config.ts"),
  logLevel: "error",
  server: { host: "127.0.0.1", port: 0 },
});
await vite.listen();
const baseUrl = vite.resolvedUrls!.local[0].replace(/\/$/, "");

try {
  // Step 1: Warm ALL 272 library thumbnails into web/public/thumbnails/warm-2/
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

    const expectedFiles = new Set<string>();
    let warmed = 0;
    for (const m of allModels) {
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
      const fileName = key + ".webp";
      expectedFiles.add(fileName);
      await fsp.writeFile(path.join(thumbDir, fileName), Buffer.from(image.split(",")[1], "base64"));
      warmed++;
    }
    // Remove any leftover orphan .webp files not in expectedFiles
    let pruned = 0;
    for (const f of fs.readdirSync(thumbDir)) {
      if (f.endsWith(".webp") && !expectedFiles.has(f)) {
        fs.unlinkSync(path.join(thumbDir, f));
        pruned++;
      }
    }
    console.log(`Warmed ${warmed} warm-2 thumbnails (pruned ${pruned} orphans) in web/public/thumbnails/${style}/`);
  } finally {
    await warmBrowser.close();
  }

  // Step 2: Walk through 6 Phase C reworked/redesigned drawings in headless Chromium and WebKit at 375x667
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

      await page.getByRole("heading", { name: model.name }).waitFor({ state: "visible", timeout: 15000 });
      await page.waitForTimeout(500);
      const startBtn = page.getByRole("button", { name: /开始搭建|开始拼|继续/ }).first();
      await startBtn.waitFor({ state: "visible", timeout: 10000 });
      await startBtn.click();

      const canvas = page.locator("canvas").first();
      await canvas.waitFor({ state: "visible", timeout: 15000 });
      await page.waitForTimeout(600);

      let clickedSteps = 0;
      for (let s = 0; s < model.steps + 3; s++) {
        const finishBtn = page.getByRole("button", { name: /拼好了|完成搭建/ }).first();
        if (await finishBtn.isVisible().catch(() => false)) {
          await finishBtn.click();
          await page.waitForTimeout(400);
          break;
        }
        const nextBtn = page.getByRole("button", { name: /下一步|下一/ }).first();
        if (await nextBtn.isVisible().catch(() => false)) {
          await nextBtn.click();
          clickedSteps++;
          await page.waitForTimeout(160);
        } else {
          break;
        }
      }
      const doneText = await page.locator("body").innerText();
      const finished = /拼好了|作品|再拼一个|完成/.test(doneText);
      report.push({
        engine: engineName,
        id,
        name: model.name,
        stepsExpected: model.steps,
        clickedSteps,
        finished,
        consoleErrors,
        pageErrors,
        badResponses,
      });
      await ctx.close();
    }
    return report;
  }

  const chBrowser = await chromium.launch({ channel: "chrome", args: ["--enable-webgl", "--ignore-gpu-blocklist"] });
  let chReport: any[];
  try {
    chReport = await runWalkthrough("chromium", chBrowser, SAMPLE_IDS);
  } finally {
    await chBrowser.close();
  }

  const wkBrowser = await webkit.launch();
  let wkReport: any[];
  try {
    wkReport = await runWalkthrough("webkit", wkBrowser, SAMPLE_IDS);
  } finally {
    await wkBrowser.close();
  }

  const combined = [...chReport, ...wkReport];
  fs.writeFileSync(path.join(evidenceDir, "phase-c-browser-verify.json"), JSON.stringify(combined, null, 2) + "\n");
  const bad = combined.filter(r => !r.finished || r.consoleErrors.length || r.pageErrors.length || r.badResponses.length);
  console.log(`Browser spot-check complete: ${combined.length - bad.length}/${combined.length} passed cleanly.`);
  if (bad.length) {
    console.error("Failures:", JSON.stringify(bad, null, 2));
    process.exitCode = 1;
  }
} finally {
  await vite.close();
}
