// Drives the UI with the recorded real recogniser responses (?mock=realNN) through the three
// cases of e2e/real-fixture-plans.ts and a full build. Screenshots: evidence/web/real-fixture/.
// Usage: node e2e/real-fixtures.mjs [mobile|desktop] [01 02 03]   (dev server on :5273)
import { chromium } from "playwright";
import fs from "node:fs";
import { saveRecordedShape } from "./inventory-fixture.mjs";
const mode = process.argv[2] ?? "mobile";
const which = process.argv.slice(3).length ? process.argv.slice(3) : ["01", "02", "03"];
const out = "evidence/web/real-fixture";
fs.mkdirSync(out, { recursive: true });
const vp = mode === "desktop" ? { width: 1366, height: 900 } : { width: 390, height: 844 };
const b = await chromium.launch({ channel: "chrome", headless: true });
for (const n of which) {
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: mode !== "desktop", hasTouch: mode !== "desktop" });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const shot = (s) => page.screenshot({ path: `${out}/${n}-${mode}-${s}.png` });
  const base = `http://127.0.0.1:5273/?mock=real${n}`;
  await page.goto(base);
  await page.evaluate(() => (localStorage.clear(), indexedDB.deleteDatabase("pinsha")));
  await page.goto(base);
  await page.getByTestId(`sample-${Number(n)}`).click();
  const t0 = Date.now();
  await page.getByTestId("result-list").waitFor({ timeout: 30000 });
  console.log(`[${n}/${mode}] results rendered ${(Date.now() - t0) / 1000}s (incl. fixture delay)`);
  await page.waitForTimeout(2000);
  await shot("01-results");
  async function openPending() {
    await page.getByTestId("organize-inventory").click();
    await page.getByTestId("inventory-tab-missing").click();
  }
  const plans = async (label) => {
    await page.locator("[data-testid=ready-list],[data-testid=almost-list],[data-testid=closest-list],[data-testid=no-plans]").first().waitFor({ timeout: 30000 });
    await page.waitForTimeout(1500);
    const c = async (id) => page.locator(`[data-testid=${id}] [data-testid=plan-card]`).count();
    const r = { ready: await c("ready-list"), almost: await c("almost-list"), fillUp: await c("closest-list") };
    console.log(`[${n}/${mode}] case ${label}: ready ${r.ready} · almost ${r.almost} · fill-up ${r.fillUp}`);
    await shot(`03-plans-${label}`);
    return r;
  };
  await plans("a");
  await openPending();
  await shot("02-inventory-pending");
  if (await page.getByTestId("inventory-detection").count()) await saveRecordedShape(page);
  await page.evaluate(() => history.back());
  await plans("b");
  await openPending();
  while (await page.getByTestId("inventory-detection").count()) await saveRecordedShape(page);
  await page.evaluate(() => history.back());
  await page.getByTestId("result-list").waitFor();
  await shot("04-results-after-review");
  const r = await plans("c");
  const card = r.ready ? page.locator("[data-testid=ready-list] [data-testid=plan-card]").first() : page.getByTestId("plan-card").first();
  await card.click();
  await page.getByTestId("start-build").waitFor();
  await page.waitForTimeout(1500);
  await shot("05-detail");
  await page.getByTestId("start-build").click();
  const total = Number((await page.getByTestId("progress").innerText()).match(/共\s*(\d+)\s*步/)[1]);
  await page.waitForTimeout(1200);
  await shot("06-build-step1");
  await page.getByTestId("step-part").first().click();
  await page.getByTestId("photo-find").waitFor();
  await page.waitForTimeout(600);
  await shot("07-photo-find");
  const findText = (await page.getByTestId("photo-find").innerText()).split("\n").slice(0, 3).join(" ");
  await page.getByTestId("sheet-close").click();
  for (let i = 0; i < total; i++) await page.getByTestId("next-step").click();
  await page.getByTestId("finish").waitFor();
  await page.waitForTimeout(1200);
  await shot("08-finish");
  console.log(`[${n}/${mode}] built ${total} steps to finish; photo-find: ${findText}; page errors: ${errs.length}`);
  await ctx.close();
}
await b.close();
