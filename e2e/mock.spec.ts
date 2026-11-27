import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// mock recogniser (?mock=1): exercises the UI without the API
const Q = "/?mock=1";
const OUT = path.resolve(process.cwd(), "evidence/web/e2e-mock");

test("mock: photo → recognised bricks → plans → build every step → finish", async ({ page }, info) => {
  fs.mkdirSync(OUT, { recursive: true });
  const shot = (n: string) => page.screenshot({ path: path.join(OUT, `${info.project.name}-${n}.png`) });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(Q);
  await page.evaluate(() => (localStorage.clear(), indexedDB.deleteDatabase("pinsha")));
  await page.goto(Q);

  await page.getByTestId("sample-1").click();
  const list = page.getByTestId("result-list");
  await expect(list).toBeVisible({ timeout: 125_000 });
  await expect(page.getByTestId("summary")).toContainText("认出了");
  const items = page.getByTestId("inventory-item");
  expect(await items.count()).toBeGreaterThan(0);
  // no part numbers in the main flow
  const text = await list.innerText();
  expect(text).not.toMatch(/\b3001\b|\b3003\b|\b3020\b/);
  await shot("results");

  // list → photo highlight
  await items.first().locator(".inv-main").click();
  await expect(page.locator("[data-testid=result-photo] polygon.hl").first()).toBeVisible();

  await page.getByTestId("see-plans").click();
  const card = page.getByTestId("plan-card").first();
  await expect(card).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  await shot("plans");
  await card.click();

  await page.getByTestId("start-build").click();
  const next = page.getByTestId("next-step");
  await expect(next).toBeVisible();
  const progress = page.getByTestId("progress");
  const total = Number((await progress.innerText()).match(/共\s*(\d+)\s*步/)![1]);
  expect(total).toBeGreaterThan(0);

  // photo-find dialog opens for a step part
  await page.getByTestId("step-part").first().click();
  await expect(page.getByTestId("photo-find")).toBeVisible();
  await shot("photo-find");
  await page.getByTestId("sheet-close").click();

  // step persists across reload
  if (total > 1) {
    await next.click();
    await expect(progress).toContainText("第 2 步");
    await page.reload();
    await expect(page.getByTestId("progress")).toContainText("第 2 步", { timeout: 15_000 });
  }
  for (let i = 0; i < total + 2; i++) {
    if (await page.getByTestId("finish").isVisible()) break;
    await page.getByTestId("next-step").click();
  }
  await expect(page.getByTestId("finish")).toBeVisible();
  await shot("finish");
  await page.getByTestId("again").click();
  await page.getByTestId("again-deduct").click();
  await expect(page.getByTestId("plan-card").first().or(page.getByTestId("no-plans"))).toBeVisible({ timeout: 30_000 });
  expect(errors).toEqual([]);
});
