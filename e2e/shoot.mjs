// Drive the web app through every screen and save screenshots to evidence/web/.
// Usage: node e2e/shoot.mjs [mobile|desktop] [query]   (dev server on :5273 must be running)
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const mode = process.argv[2] ?? "mobile";
const query = process.argv[3] ?? "?mock=1";
const sample = process.argv[4] ?? "1";
const out = path.resolve(process.env.OUT ?? "evidence/web");
fs.mkdirSync(out, { recursive: true });
const base = process.env.WEB ?? "http://127.0.0.1:5273/";
const vp = mode === "desktop" ? { width: 1366, height: 900 } : { width: 390, height: 844 };

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--enable-gpu"] });
const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: mode !== "desktop", hasTouch: mode !== "desktop", locale: "zh-CN" });
const page = await ctx.newPage();
const logs = [];
page.on("console", (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
const shot = async (name) => {
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, `${mode}-${name}.png`), fullPage: false });
  console.log("shot", name);
};
const t0 = Date.now();
await page.goto(base + query);
await page.evaluate(() => (localStorage.clear(), indexedDB.deleteDatabase("pinsha")));
await page.goto(base + query);
await page.getByTestId("sample-1").waitFor();
await shot("01-home");
await page.getByTestId(`sample-${sample}`).click();
await page.getByTestId("recognizing").waitFor({ timeout: 5000 }).catch(() => {});
await shot("02-recognizing");
await page.getByTestId("result-list").waitFor({ timeout: 125000 });
await page.waitForTimeout(1500);
await shot("03-results");
const unsure = page.getByTestId("uncertain-item");
if (await unsure.count()) {
  await unsure.first().scrollIntoViewIfNeeded();
  await shot("03b-results-uncertain");
}
const item = page.getByTestId("inventory-item").first();
if (await item.count()) {
  await item.locator(".inv-main").click();
  await page.waitForTimeout(300);
  await shot("03c-results-selected");
  await item.getByTestId("edit-group").click();
  await page.getByTestId("edit-sheet").waitFor();
  await page.waitForTimeout(1200);
  await shot("03d-edit-sheet");
  await page.getByTestId("sheet-close").click();
}
await page.getByTestId("add-missed").click();
await page.getByTestId("add-sheet").waitFor();
await page.waitForTimeout(1200);
await shot("03e-add-sheet");
await page.getByTestId("sheet-close").click();
await page.getByTestId("see-plans").click();
await page.getByTestId("plan-card").first().waitFor({ timeout: 20000 });
await page.waitForTimeout(2500);
await shot("04-plans");
console.log("match ms (last recommend call):", await page.evaluate(() => window.__pinshaMatchMs));
await page.getByTestId("plan-card").first().click();
await page.getByTestId("start-build").waitFor();
await page.waitForTimeout(2000);
await shot("05-detail");
await page.getByTestId("start-build").click();
await page.getByTestId("next-step").waitFor();
await page.waitForTimeout(1500);
await shot("06-build-step1");
await page.getByTestId("next-step").click();
await page.waitForTimeout(1500);
await shot("06-build-step2");
await page.getByTestId("step-part").first().click();
await page.getByTestId("photo-find").waitFor();
await page.waitForTimeout(600);
await shot("07-photo-find");
await page.getByTestId("sheet-close").click();
// reload persistence check
await page.reload();
await page.getByTestId("next-step").waitFor({ timeout: 10000 });
const prog = await page.getByTestId("progress").innerText();
console.log("after reload progress:", prog.replace(/\s+/g, " "));
await page.getByTestId("step-part").first().click();
await page.getByTestId("photo-find").waitFor();
await page.waitForTimeout(800);
await shot("07c-photo-find-after-reload");
console.log("photo href after reload:", await page.evaluate(() => document.querySelector("[data-testid=photo-find] image")?.getAttribute("href")?.slice(0, 20) ?? "none"));
await page.getByTestId("sheet-close").click();
for (let i = 0; i < 80; i++) {
  if (await page.getByTestId("finish").count()) break;
  await page.getByTestId("next-step").click();
  await page.waitForTimeout(120);
}
await page.getByTestId("finish").waitFor();
console.log("auto camera turns:", await page.evaluate(() => window.__pinshaAutoTurns ?? 0), "match ms:", await page.evaluate(() => window.__pinshaMatchMs));
await page.waitForTimeout(1500);
await shot("08-done");
await page.getByTestId("again").click();
await shot("08b-done-again");
console.log("total s", (Date.now() - t0) / 1000);
fs.writeFileSync(path.join(out, `${mode}-console.log`), logs.join("\n"));
console.log(logs.filter((l) => /error|warn/i.test(l)).slice(0, 20).join("\n"));
await browser.close();
