// Reuse the repository's two-angle Chrome renderer with generated model sources in memory.
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";
import type { LibraryCandidate } from "../../core/generators/types";
import { root } from "../src/lib";
import type { Review } from "./selection";

function dimensionLabel(c: LibraryCandidate) {
  if (c.category === "box") {
    const d = c.cavityCm;
    return `内腔 ${d.width} × ${d.depth} × ${d.height} cm`;
  }
  if (c.category === "display" && c.figureFootprintCm) {
    return `净面 ${c.figureFootprintCm.width} × ${c.figureFootprintCm.depth} cm · 净空 ≥${c.figureClearanceCm ?? 10.5} cm`;
  }
  if (c.category !== "base") return c.variantLabel ?? `${c.width} × ${c.depth} 凸点`;
  if (c.size === "figure-medium" || c.size === "figure-large") {
    return `手办净面 ${c.figureFootprintCm?.width} × ${c.figureFootprintCm?.depth} cm · 斜撑冰箱贴`;
  }
  return `平台外沿 ${c.width} × ${c.depth} 凸点 · ${c.figures} 人仔`;
}

export async function renderDesigns(designs: Review[], stage: string) {
  const server = await createServer({ root, cacheDir: path.join(root, ".tmp/vite-library-render"), publicDir: path.join(root, "web/public"), resolve: { alias: { "@core": path.join(root, "core") } }, configFile: false, logLevel: "error",
    server: { host: "127.0.0.1", port: 0 }, optimizeDeps: { entries: ["render/model-review.html"] } });
  await server.listen();
  try {
    const browser = await chromium.launch({ channel: "chrome", args: ["--enable-webgl", "--ignore-gpu-blocklist"] });
    try {
      const page = await browser.newPage({ viewport: { width: 1460, height: 920 } });
      const models = new Map(designs.map(({ candidate: c }) => [c.model.id, c.model]));
      await page.route("**/models/fixed/*.json*", async route => {
        const model = models.get(path.basename(new URL(route.request().url()).pathname, ".json"));
        if (!model) throw new Error("Renderer requested an unknown model");
        await route.fulfill({ json: model });
      });

      const groups = new Map<string, Review[]>();
      for (const design of designs) {
        const { series, category } = design.candidate;
        const key = series ?? category;
        const group = groups.get(key) ?? [];
        group.push(design); groups.set(key, group);
      }
      const titles: Record<string, string> = { box: "收纳盒", base: "冰箱贴底座", A: "像素画",
        B: "桌面小物", C: "收纳盒扩展", D: "人仔与盲盒展示", E: "口袋玩具、常见零件小物与方块改写",
        F: "阶段 A 样张 · 新造型与手办底座" };
      const sheets: string[] = [];
      for (const [key, rows] of groups) {
        if (key === "base") rows.sort((a, b) => a.candidate.size.localeCompare(b.candidate.size));
        const url = new URL("/render/model-review.html", server.resolvedUrls!.local[0]);
        url.search = new URLSearchParams({ ids: rows.map(d => d.candidate.model.id).join(","),
          size: "512", cols: "5", title: titles[key] + " · 成品审阅" }).toString();
        await page.goto(url.href);
        const status = await page.waitForFunction(() => {
          const w = window as Window & { __done?: boolean; __error?: string };
          return w.__error || w.__done;
        }, null, { timeout: 120000 });
        const value = await status.jsonValue();
        if (value !== true) throw new Error("Chrome render failed: " + value);

        for (const { candidate, stats } of rows) {
          const { model } = candidate;
          const card = page.locator("#card-" + model.id);
          if (candidate.category === "mosaic") {
            await card.locator("canvas").first().evaluate(async (el, model) => {
              const modulePath = "/models/gen/top-view.ts";
              const { drawPicture } = await import(/* @vite-ignore */ modulePath);
              await drawPicture(model, el);
            }, model);
            await card.locator(".cap").first().evaluate(el => { el.textContent = "正上方"; });
          }
          const png = await card.locator("canvas").first().evaluate(el => (el as HTMLCanvasElement).toDataURL("image/png"));
          await fs.writeFile(path.join(stage, model.id, model.id + ".png"), Buffer.from(png.split(",")[1], "base64"));
          await card.locator(".label").evaluate((el, { title, detail, dims }) => {
            el.textContent = title;
            for (const line of [detail, dims]) {
              const small = document.createElement("small");
              small.textContent = line;
              el.append(small);
            }
          }, { title: model.name, detail: `${stats.pieces} 件 · ${stats.steps} 步`, dims: dimensionLabel(candidate) });
        }
        await page.addStyleTag({ content: `
          * { box-sizing: border-box }
          body { padding: 20px; width: 1440px; color: #242b30; font-family: "PingFang SC", sans-serif }
          h1 { margin: 0 0 16px; font-size: 22px }
          #grid { grid-template-columns: repeat(5, 1fr); gap: 9px }
          .card { min-width: 0; padding: 10px 8px; border-color: #cbd1ce }
          .label { font-size: 17px; margin: 0 3px 5px; line-height: 1.3 }
          .label small { display: block; font-size: 13px; margin: 3px 0 0 }
          .views { align-items: end; justify-content: center; gap: 0 }
          .views canvas { width: 156px; height: 156px }
          .views > :last-child canvas { width: 89px; height: 89px }
          .cap { font-size: 10px }
        ` });
        const file = key + "-review.png";
        await page.locator("body").screenshot({ path: path.join(stage, file) });
        sheets.push(file);
        if (key === "A") {
          // Keep the primary view at its actual card size so this sheet tests legibility at 64 px.
          const small = await page.evaluate(() => {
            const cards = Array.from(document.querySelectorAll(".card"));
            const columns = 6, width = 116, height = 99;
            const sheet = document.createElement("canvas");
            sheet.width = columns * width;
            sheet.height = Math.ceil(cards.length / columns) * height;
            const ctx = sheet.getContext("2d")!;
            ctx.fillStyle = "white";
            ctx.fillRect(0, 0, sheet.width, sheet.height);
            ctx.imageSmoothingQuality = "high";
            ctx.textAlign = "center";
            ctx.font = '13px "PingFang SC", sans-serif';
            cards.forEach((card, i) => {
              const centre = ((i % columns) + 0.5) * width;
              const top = Math.floor(i / columns) * height + 4;
              ctx.drawImage(card.querySelector("canvas")!, centre - 32, top, 64, 64);
              ctx.fillStyle = "#242b30";
              ctx.fillText(card.querySelector(".label")!.firstChild!.textContent!, centre, top + 82);
            });
            return sheet.toDataURL("image/png").split(",")[1];
          });
          await fs.writeFile(path.join(stage, "A-64.png"), Buffer.from(small, "base64"));
          sheets.push("A-64.png");
        }
      }
      return sheets;
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
}
