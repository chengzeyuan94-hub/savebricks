// Robustness test on the hard real photos 02 (dense heap) and 03 (bin): recognition finishes
// without error, the results screen and the crowded hint work, the plan list is never empty,
// a card and its detail screen open, and there are no page or console errors.
// Screenshots: evidence/e2e/<photo>/<project>/NN-<screen>.png
import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const PHOTOS = [
  { name: "02-heap", sample: "sample-2", file: "web/public/samples/02.jpg" },
  { name: "03-bin", sample: "sample-3", file: "web/public/samples/03.jpg" },
];

for (const photo of PHOTOS) {
  test(`robust: ${photo.name}`, async ({ page, baseURL }, info) => {
    const pageOrigin = new URL(baseURL!);
    const api = process.env.VITE_API ?? pageOrigin.protocol + "//" + pageOrigin.hostname + ":8273";
    const dir = path.join(ROOT, "evidence/e2e", photo.name, info.project.name);
    fs.mkdirSync(dir, { recursive: true });
    let n = 0;
    const shot = async (screen: string) => {
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(dir, `${String(++n).padStart(2, "0")}-${screen}.png`) });
    };
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
    // what the recogniser says about crowding, read from the app's own request
    let crowded: boolean | null = null;
    let lowQuality = false;
    page.on("response", async (r) => {
      if (r.url().startsWith(api) && r.url().includes("/recognize") && r.ok()) {
        const result = await r.json();
        lowQuality = result.quality === "low";
        crowded = Boolean(result.crowded);
      }
    });

    await page.goto("/");
    await page.evaluate(() => (localStorage.clear(), indexedDB.deleteDatabase("pinsha")));
    await page.goto("/");
    await expect(page.getByTestId(photo.sample)).toBeVisible();
    await page.getByTestId(photo.sample).click();
    await expect(page.getByTestId("recognizing")).toBeVisible();
    await shot("recognizing");

    const t0 = Date.now();
    await expect(page.getByTestId("result-list").or(page.getByTestId("recognize-error"))).toBeVisible({ timeout: 120_000 });
    await expect(page.getByTestId("recognize-error"), "recognition finished without error").toHaveCount(0);
    const recogniseS = (Date.now() - t0) / 1000;
    expect(recogniseS).toBeLessThanOrEqual(120);
    await page.waitForTimeout(1500);
    await shot("results");

    const summary = page.getByTestId("summary");
    await expect(summary).toContainText(/可用\s*\d+\s*块/);
    await expect.poll(() => crowded, { message: "recognize response seen" }).not.toBeNull();
    const hint = page.getByTestId("crowded-hint");
    const photoSize = await page.evaluate(() => JSON.parse(localStorage.getItem("pinsha-state-v1")!).photoSize);
    const qualityAdvice = lowQuality || Math.max(photoSize.width, photoSize.height) < 1500;
    await expect(page.getByTestId("quality-retake")).toHaveCount(qualityAdvice ? 1 : 0);
    if (crowded && !qualityAdvice) await expect(hint).toHaveText("把叠在一起的零件摊开再拍，会更好认。");
    else await expect(hint).toHaveCount(0);
    console.log(`[${photo.name}/${info.project.name}] recognised in ${recogniseS.toFixed(1)} s · ${await summary.innerText()} · crowded ${crowded} · ${await page.getByTestId("organize-inventory").innerText()}`);

    await expect(page.getByTestId("organize-inventory")).toBeVisible();
    await expect(page.getByTestId("plan-card").first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(2500);
    await shot("plans");
    const count = (id: string) => page.locator(`[data-testid=${id}] [data-testid=plan-card]`).count();
    const all = await page.getByTestId("plan-card").count();
    console.log(`[${photo.name}/${info.project.name}] plans: ready ${await count("ready-list")}, almost ${await count("almost-list")}, fill-up ${await count("closest-list")}`);
    expect(all, "plan list is not empty").toBeGreaterThanOrEqual(1);

    await page.getByTestId("plan-card").first().click();
    await expect(page.getByTestId("start-build")).toBeVisible();
    await expect(page.getByTestId("bom")).toBeVisible();
    await page.waitForTimeout(1500);
    await shot("detail");
    expect(errors).toEqual([]);
  });
}
