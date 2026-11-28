import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// mock recogniser (?mock=1): exercises the UI without the API
// Supply the local project root to exercise the same flow with the private family replay.
const replayRoot = process.env.SAVEBRICK_IMG_7620_ROOT;
const Q = replayRoot ? "/" : "/?mock=1";
const OUT = path.resolve(process.cwd(), "evidence/web/e2e-mock");

test("mock: photo → recognised bricks → plans → build every step → finish", async ({ page }, info) => {
  const takeShots = !replayRoot && !process.env.SAVEBRICK_MOCK_PORT;
  if (takeShots) fs.mkdirSync(OUT, { recursive: true });
  const shot = async (n: string) => {
    if (takeShots) await page.screenshot({ path: path.join(OUT, `${info.project.name}-${n}.png`) });
  };
  let replayCalls = 0;
  if (replayRoot) {
    const record = JSON.parse(fs.readFileSync(path.join(replayRoot, "evidence/real-home/pred/IMG_7620-proto-2048.json"), "utf8"));
    await page.route("**/recognize", async route => {
      replayCalls++;
      await route.fulfill({ json: { image: { width: record.size[0], height: record.size[1] }, detections: record.detections, crowded: false } });
    });
  }
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(Q);
  await page.evaluate(() => (localStorage.clear(), indexedDB.deleteDatabase("pinsha")));
  await page.goto(Q);

  if (replayRoot) {
    await page.getByTestId("take-photo").click();
    await page.getByTestId("pick-photo").click();
    const chooser = page.waitForEvent("filechooser");
    await page.getByTestId("agree").click();
    await (await chooser).setFiles(path.join(replayRoot, "data/real-home/img2048/IMG_7620.jpg"));
  } else {
    await page.getByTestId("sample-1").click();
  }
  const list = page.getByTestId("result-list");
  await expect(list).toBeVisible({ timeout: 125_000 });
  const summary = page.getByTestId("summary");
  const organize = page.getByTestId("organize-inventory");
  await expect(summary).toContainText(/可用\s*\d+\s*块/);
  await expect(organize).toContainText(/待确认\s*[1-9]\d*\s*块/);
  const available = Number((await summary.innerText()).match(/可用\s*(\d+)/)![1]);
  const pending = Number((await organize.innerText()).match(/待确认\s*(\d+)/)![1]);
  await expect(list.getByTestId("uncertain-item")).toHaveCount(0);
  await expect(page.getByTestId("see-plans")).toHaveCount(0);
  expect(await list.innerText()).not.toMatch(/\b3001\b|\b3003\b|\b3020\b/);
  await shot("results");

  await organize.click();
  const items = page.getByTestId("inventory-item");
  await expect(page.getByTestId("inventory-tab-ready")).toBeVisible();
  await expect(page.getByTestId("inventory-tab-missing")).toHaveAttribute("aria-selected", "true");
  expect(Number((await page.getByTestId("inventory-tab-missing").innerText()).match(/\d+/)![0])).toBe(pending);
  await page.getByTestId("inventory-tab-ready").click();
  expect(Number((await page.getByTestId("inventory-tab-ready").innerText()).match(/\d+/)![0])).toBe(available);
  if (replayRoot) {
    expect(await items.count()).toBe(0);
    await expect(page.getByTestId("confirm-all")).toHaveCount(0);
    // The independent review identifies this particular physical object as a 2×4 plate.
    await page.getByTestId("inventory-tab-missing").click();
    await page.locator('[data-testid="inventory-detection"][data-detection$=":d86"]').click();
    await expect(page.locator('[data-testid="edit-crop"] polygon.hl')).toBeVisible();
    await page.getByTestId("edit-sheet").getByRole("button", { name: "薄板", exact: true }).click();
    await page.getByTestId("pick-3020").click();
    await page.getByTestId("edit-save").click();
    await page.getByTestId("inventory-tab-ready").click();
    await expect(items).toHaveCount(1);
  } else {
    expect(await items.count()).toBeGreaterThan(0);
    await page.getByTestId("inventory-tab-missing").click();
    await page.getByTestId("inventory-detection").first().click();
    await expect(page.locator('[data-testid="edit-crop"] polygon.hl')).toBeVisible();
    await page.getByTestId("sheet-close").click();
    await expect(page.getByTestId("edit-sheet")).toHaveCount(0);
  }
  await page.evaluate(() => history.back());
  await expect(list).toBeVisible();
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
  for (let step = total > 1 ? 2 : 1; step <= total; step++) {
    await next.click();
    if (step < total) await expect(progress).toContainText(`第 ${step + 1} 步`);
  }
  await expect(page.getByTestId("finish")).toBeVisible();
  await shot("finish");
  await page.getByTestId("again").click();
  await page.getByTestId("again-deduct").click();
  await expect(page.getByTestId("plan-card").or(page.getByTestId("no-plans")).first()).toBeVisible({ timeout: 30_000 });
  expect(errors).toEqual([]);
  if (replayRoot) expect(replayCalls).toBe(1);
});
