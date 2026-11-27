// Real end-to-end test, FULL flow: the recognition API on :8273 + the web app on :5273, no mocks.
// Photos: real photo 01 (primary target, via the "试试示例照片" button) and the first two held-out
// synthetic spread photos (uploaded through the file input, e2e/fixtures/synth-spread-00000N.jpg).
// Per photo: recognise → results (confirm the first uncertain card with its first candidate, like a
// user would) → plan list (≥ 3 cards in 现在就能拼 + 只差几件) → first buildable model → every step
// (photo-find once) → finish. Screenshots: evidence/e2e/<photo>/<project>/NN-<screen>.png
import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const fixture = (f: string) => path.join(ROOT, "e2e/fixtures", f);

const PHOTOS: { name: string; sample?: string; file?: string }[] = [
  { name: "01-towel", sample: "sample-1" },
  { name: "synth-spread-000000", file: fixture("synth-spread-000000.jpg") },
  { name: "synth-spread-000001", file: fixture("synth-spread-000001.jpg") },
];

for (const photo of PHOTOS) {
  test(`real: ${photo.name}`, async ({ page }, info) => {
    if (photo.file) expect(fs.existsSync(photo.file), `fixture ${photo.file} exists`).toBe(true);

    const dir = path.join(ROOT, "evidence/e2e", photo.name, info.project.name);
    fs.mkdirSync(dir, { recursive: true });
    let n = 0;
    const shot = async (screen: string) => {
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(dir, `${String(++n).padStart(2, "0")}-${screen}.png`) });
    };
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/");
    await page.evaluate(() => (localStorage.clear(), indexedDB.deleteDatabase("pinsha")));
    await page.goto("/");
    await expect(page.getByTestId("sample-1")).toBeVisible();
    await shot("home");

    if (photo.file) await page.getByTestId("file-input").setInputFiles(photo.file);
    else await page.getByTestId(photo.sample!).click();
    await expect(page.getByTestId("recognizing")).toBeVisible();
    await shot("recognizing");

    const t0 = Date.now();
    await expect(page.getByTestId("result-list").or(page.getByTestId("recognize-error"))).toBeVisible({ timeout: 120_000 });
    await expect(page.getByTestId("recognize-error"), "recognition failed").toHaveCount(0);
    const recogniseS = (Date.now() - t0) / 1000;
    await page.waitForTimeout(1500); // thumbnails
    await shot("results");
    const summary = await page.getByTestId("summary").innerText();
    const uncertain = await page.getByTestId("uncertain-item").count();
    const groups = await page.getByTestId("inventory-item").count();
    const other = (await page.getByTestId("other-parts").count()) ? await page.getByTestId("other-parts").innerText() : "其他零件 0";
    console.log(`[${photo.name}/${info.project.name}] recognised in ${recogniseS.toFixed(1)} s · ${summary} · uncertain cards shown ${uncertain} · inventory kinds shown ${groups} · ${other}`);

    // a real user confirms the first uncertain card by tapping its first candidate
    if (uncertain > 0) {
      const first = page.getByTestId("uncertain-item").first();
      const cand = first.getByTestId("candidate");
      if (await cand.count()) {
        await cand.first().click();
        await expect(page.getByTestId("uncertain-item")).toHaveCount(uncertain - 1);
        await shot("results-confirmed");
      }
    }

    await page.getByTestId("see-plans").click();
    await expect(page.getByTestId("ready-list").or(page.getByTestId("almost-list")).or(page.getByTestId("no-plans")).first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(2500); // model thumbnails
    await shot("plans");
    const ready = page.locator("[data-testid=ready-list] [data-testid=plan-card]");
    const almost = page.locator("[data-testid=almost-list] [data-testid=plan-card]");
    const nReady = await ready.count(), nAlmost = await almost.count();
    const nFill = await page.locator("[data-testid=closest-list] [data-testid=plan-card]").count();
    console.log(`[${photo.name}/${info.project.name}] plans: ready ${nReady}, almost ${nAlmost}, fill-up ${nFill}`);
    expect(nReady + nAlmost, "plan list shows ≥ 3 models that are buildable now or miss 1–3 bricks").toBeGreaterThanOrEqual(3);

    await (nReady ? ready.first() : page.getByTestId("plan-card").first()).click();
    await expect(page.getByTestId("start-build")).toBeVisible();
    await page.waitForTimeout(1500);
    await shot("detail");
    await page.getByTestId("start-build").click();

    const progress = page.getByTestId("progress");
    await expect(progress).toBeVisible();
    const total = Number((await progress.innerText()).match(/共\s*(\d+)\s*步/)![1]);
    await page.waitForTimeout(1200);
    await shot("build-step-1");

    await page.getByTestId("step-part").first().click();
    await expect(page.getByTestId("photo-find")).toBeVisible();
    await shot("photo-find");
    await page.getByTestId("sheet-close").click();

    for (let i = 1; i < total; i++) {
      await page.getByTestId("next-step").click();
      await expect(progress).toContainText(`第 ${i + 1} 步`);
      if (i === total - 1) {
        await page.waitForTimeout(1200);
        await shot(`build-step-${total}`);
      }
    }
    await page.getByTestId("next-step").click();
    await expect(page.getByTestId("finish")).toBeVisible();
    await page.waitForTimeout(1200);
    await shot("finish");
    console.log(`[${photo.name}/${info.project.name}] built ${total} steps to the finish screen`);
    expect(errors).toEqual([]);
  });
}
