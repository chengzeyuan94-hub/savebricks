// Renders model review images:
//   evidence/models/<id>.png      (front-left + back-right views side by side, labelled)
//   evidence/models/sheet-<n>.png (contact sheets, 12 models each)
//   npx tsx render/shoot-model-review.ts                 (all models in models/fixed)
//   IDS=duck-small,pig npx tsx render/shoot-model-review.ts   (only these; no sheets)
//   IDS=a,b REVIEW_SHEET=.tmp/batch.png npx tsx render/shoot-model-review.ts   (plus one ad-hoc sheet)
// Starts its own Vite server on 127.0.0.1:8320 and stops it at the end.
import { createServer } from "vite";
import { chromium } from "playwright";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const port = Number(process.env.PORT ?? 8320);
const size = Number(process.env.SIZE ?? 360);
const per = Number(process.env.PER ?? 12);
const sheetCols = Number(process.env.COLS ?? 3);
const sheetSize = Number(process.env.SHEET_SIZE ?? 300);
const outDir = join(root, "evidence", "models");

async function main() {
  const all = readdirSync(join(root, "models", "fixed")).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort();
  const ids = process.env.IDS ? process.env.IDS.split(",") : all;
  mkdirSync(outDir, { recursive: true });
  const server = await createServer({
    root, configFile: false, logLevel: "warn",
    server: { port, strictPort: true, host: "127.0.0.1" },
    optimizeDeps: { entries: ["render/model-review.html"] },
  });
  await server.listen();
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage({ viewport: { width: 2 * (2 * size + 30) + 40, height: 900 } });
    page.on("console", (m) => { if (m.type() === "error") console.error("[page]", m.text()); });
    const load = async (url: string) => {
      await page.goto(url);
      await page.waitForFunction(() => (window as any).__done || (window as any).__error, null, { timeout: 120000 });
      const err = await page.evaluate(() => (window as any).__error);
      if (err) throw new Error(err);
    };
    await load(`http://127.0.0.1:${port}/render/model-review.html?ids=${ids.join(",")}&cols=2&size=${size}`);
    for (const id of ids) {
      const file = join(outDir, `${id}.png`);
      await page.locator(`#card-${id}`).screenshot({ path: file });
    }
    console.log(`wrote ${ids.length} model images to ${outDir}`);
    if (!process.env.IDS) {
      // stale images of models no longer in the library (dropped-*.png are kept on purpose)
      for (const f of readdirSync(outDir)) {
        if (/^(sheet|dropped)-/.test(f) || !f.endsWith(".png")) continue;
        if (!ids.includes(f.slice(0, -4))) rmSync(join(outDir, f));
      }
    }
    if (process.env.IDS && process.env.REVIEW_SHEET) {
      // ad-hoc sheet of the selected models (for reviewing a redesign batch)
      await page.setViewportSize({ width: sheetCols * (2 * sheetSize + 30) + 40, height: 900 });
      await load(`http://127.0.0.1:${port}/render/model-review.html?ids=${ids.join(",")}&cols=${sheetCols}&size=${sheetSize}`);
      await page.screenshot({ path: process.env.REVIEW_SHEET, fullPage: true });
      console.log("wrote", process.env.REVIEW_SHEET);
    }
    if (!process.env.IDS) {
      for (const f of readdirSync(outDir)) if (/^sheet-\d+\.png$/.test(f)) rmSync(join(outDir, f));
      const n = Math.ceil(ids.length / per);
      await page.setViewportSize({ width: sheetCols * (2 * sheetSize + 30) + 40, height: 900 });
      for (let i = 0; i < n; i++) {
        const chunk = ids.slice(i * per, i * per + per);
        const title = encodeURIComponent(`拼啥 固定模型库 · 第 ${i + 1}/${n} 页（共 ${ids.length} 个）`);
        await load(`http://127.0.0.1:${port}/render/model-review.html?ids=${chunk.join(",")}&cols=${sheetCols}&size=${sheetSize}&title=${title}`);
        const file = join(outDir, `sheet-${i + 1}.png`);
        await page.screenshot({ path: file, fullPage: true });
        console.log("wrote", file);
      }
    }
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
