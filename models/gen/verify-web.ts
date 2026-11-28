// Start ./dev.sh, then run: npx tsx models/gen/verify-web.ts --expansion
// WEB_ACCEPTANCE_URL / WEB_EVIDENCE_DIR optionally target a separately running compatibility build.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { root } from "../src/lib";
import { expansionDemoPile, piles } from "./piles";

const expansion = process.argv.includes("--expansion");
const pile = expansion ? expansionDemoPile : piles[1];
const count = pile.inventory.reduce((n, line) => n + line.count, 0);
const address = process.env.WEB_ACCEPTANCE_URL ?? "http://127.0.0.1:5273/";
const evidence = process.env.WEB_EVIDENCE_DIR ?? path.join(root, "evidence/gen", expansion ? "v6" : "");
const targets = expansion
  ? [["mosaic-digit-0-6", "web-mosaic"], ["desk-tray-4x6", "web-tray"], ["box-plate-wall-4x4-h1", "web-plate-box"]]
  : [["box-", "recommendations"], ["base-", "recommendations-base"]];

const browser = await chromium.launch({ channel: "chrome", args: ["--enable-webgl", "--ignore-gpu-blocklist"] });
try {
  const page = await browser.newPage({ viewport: { width: 424, height: 840 }, deviceScaleFactor: 1.5 });
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("response", r => { if (r.status() >= 500) errors.push(r.status() + " " + new URL(r.url()).pathname); });
  // In a new browser profile seed only the saved inventory, then let the app run its normal
  // startup and restore code. No recognition, ranking, view components or requests are mocked.
  await page.addInitScript(inventory => {
    if (!localStorage.getItem("pinsha-state-v1")) localStorage.setItem("pinsha-state-v1", JSON.stringify({
      screen: "home", recognition: { image: { width: 1, height: 1 }, detections: [], crowded: false },
      added: inventory, edits: {}, consumedDetections: [], consumedAdded: [],
    }));
  }, pile.inventory);
  await page.goto(address);
  const index = await page.request.get(new URL("/library/index.json", address).href).then(r => r.json()) as {
    models: { id: string; name: string; steps: number }[];
  };
  const reuse = page.getByTestId("last-inventory");
  try {
    await reuse.waitFor({ timeout: 15000 });
  } catch (error) {
    throw new Error(`库存入口加载失败 · ${address} · ${errors.join(" / ") || (await page.locator("body").innerText()).slice(0, 300)}`, { cause: error });
  }
  assert.match(await reuse.innerText(), new RegExp(`上次的零件.*${count}\\s*[件块]`));
  await reuse.click();
  const plans = page.getByTestId("see-plans"), ready = page.getByTestId("ready-list");
  const eligible = expansion ? ready : ready.or(page.getByTestId("alternate-list"));
  const any = page.getByTestId("target-any");
  await any.or(plans).or(eligible).first().waitFor();
  if (await any.isVisible()) await any.click();
  else if (await plans.isVisible()) await plans.click();
  await fs.mkdir(evidence, { recursive: true });

  const seen: string[] = [];
  for (const [prefix, file] of targets) {
    await eligible.first().waitFor();
    const hero = page.locator(`[data-testid="target-result"][data-plan${expansion ? "=" : "^="}"${prefix}"]`);
    const isFeatured = await hero.count() > 0;
    const card = isFeatured ? hero : eligible.locator(`[data-plan${expansion ? "=" : "^="}"f:${prefix}"]`).first();
    // The current recommendations show six cards per horizontal group initially.
    const more = eligible.getByRole("button", { name: /更多图纸/ }).first();
    while (!(await card.count()) && await more.count()) await more.click();
    await card.waitFor({ timeout: 10000 });
    const id = (await card.getAttribute("data-plan"))?.replace(/^f:/, "");
    const model = index.models.find(m => m.id === id);
    assert.ok(model, "推荐项须对应实际发布的图纸");
    assert.ok((await card.innerText()).includes(model.name));
    if (isFeatured) assert.match(await card.innerText(), expansion ? /能拼！/ : /能拼/);
    await card.locator("img").first().evaluate(async el => { await (el as HTMLImageElement).decode(); });
    const action = isFeatured ? card.getByTestId("target-action") : card;
    // Keyboard focus shows which ordinary recommendation leads to the following instructions.
    await page.keyboard.press("Tab");
    await action.focus();
    await page.evaluate(() => window.scrollTo({ left: 0, top: 0, behavior: "instant" }));
    await card.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo({ left: 0, top: window.scrollY, behavior: "instant" }));
    await page.screenshot({ path: path.join(evidence, file + ".png"), animations: "disabled" });
    await action.click();
    await page.getByTestId("bom").locator("li").first().waitFor();
    await page.getByTestId("start-build").click();
    for (let i = 1; i <= model.steps; i++) {
      if (i > 1) await page.getByTestId("next-step").click();
      const progress = page.getByTestId("progress");
      await progress.waitFor();
      const compact = (await progress.innerText()).replace(/\s/g, "");
      assert.ok(compact.includes(`第${i}步/共${model.steps}步`), compact);
      await page.getByTestId("step-part").first().waitFor();
    }
    seen.push(`${model.name}（${model.steps}步）`);
    await page.getByTestId("back").click();
    await page.getByTestId("bom").waitFor();
    await page.getByTestId("back").click();
  }
  assert.deepEqual(errors, []);
  console.log(`${address} · ${index.models.length} 张图纸 · 恢复 ${pile.name} ${count} 块 · 能拼 → 清单 → 全步骤：${seen.join("、")}`);
} finally {
  await browser.close();
}
