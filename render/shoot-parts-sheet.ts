// Renders the parts verification sheets to evidence/catalog/parts-sheet-<n>.png
//   npx tsx render/shoot-parts-sheet.ts            (starts its own Vite server on port 8310, stops it at the end)
//   PER=9 COLS=3 SIZE=300 npx tsx render/shoot-parts-sheet.ts
//   IDS=3040,6091 COLS=3 npx tsx render/shoot-parts-sheet.ts   (detail sheet evidence/catalog/parts-sheet-detail.png)
import { createServer } from "vite";
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const port = Number(process.env.PORT ?? 8310);
const per = Number(process.env.PER ?? 9);
const cols = Number(process.env.COLS ?? 3);
const size = Number(process.env.SIZE ?? 300);
const outDir = join(root, "evidence", "catalog");

async function main() {
  const parts = JSON.parse(readFileSync(join(root, "catalog", "parts.json"), "utf8")).parts as unknown[];
  const pages = Math.ceil(parts.length / per);
  mkdirSync(outDir, { recursive: true });
  const server = await createServer({
    root,
    configFile: false,
    logLevel: "warn",
    server: { port, strictPort: true, host: "127.0.0.1" },
    optimizeDeps: { entries: ["render/parts-sheet.html"] },
  });
  await server.listen();
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage({ viewport: { width: cols * (2 * size + 30) + 40, height: 800 } });
    page.on("console", (m) => { if (m.type() === "error") console.error("[page]", m.text()); });
    if (process.env.IDS) {
      // detail sheet of selected parts at a larger size
      const big = Number(process.env.DETAIL_SIZE ?? 420);
      await page.setViewportSize({ width: cols * (2 * big + 30) + 40, height: 800 });
      await page.goto(`http://127.0.0.1:${port}/render/parts-sheet.html?ids=${process.env.IDS}&cols=${cols}&size=${big}`);
      await page.waitForFunction(() => (window as any).__done || (window as any).__error, null, { timeout: 60000 });
      const file = join(outDir, `parts-sheet-detail.png`);
      await page.screenshot({ path: file, fullPage: true });
      console.log("wrote", file);
      return;
    }
    for (let i = 0; i < pages; i++) {
      await page.goto(`http://127.0.0.1:${port}/render/parts-sheet.html?page=${i}&per=${per}&cols=${cols}&size=${size}`);
      await page.waitForFunction(() => (window as any).__done || (window as any).__error, null, { timeout: 60000 });
      const err = await page.evaluate(() => (window as any).__error);
      if (err) throw new Error(err);
      const file = join(outDir, `parts-sheet-${i + 1}.png`);
      await page.screenshot({ path: file, fullPage: true });
      console.log("wrote", file);
    }
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
