// With only one black eye, the nine-piece duck can use a red eye now.
// Add the missing black eye through inventory and check that the same duck turns green.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { launchBrowser } from "./ui-browser.mjs";

const output = path.resolve(process.env.COLOUR_OUTPUT ?? "evidence/ui/colour-states");
await mkdir(output, { recursive: true });
const browser = await launchBrowser();
const page = await browser.newPage({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: "zh-CN",
});
const el = id => page.getByTestId(id);
const stock = [
  ["圆形", "6141", 0, 1], ["砖", "3001", 14, 1], ["砖", "3003", 14, 1],
  ["薄板", "3020", 25, 1], ["薄板", "3022", 25, 1], ["薄板", "3023", 14, 1],
  ["斜坡", "3039", 14, 1], ["光面板", "3069", 14, 1], ["圆形", "6141", 4, 1],
  ["砖", "3004", 72, 2], ["砖", "3010", 70, 1],
];
const blackEye = () => page.getByRole("button", { name: "修改黑色1×1 圆薄板", exact: true });
const shot = name => page.screenshot({ path: path.join(output, "next-blue-" + name + ".png"), animations: "disabled" });

async function chooseDuck() {
  await el("last-inventory").click();
  await page.getByRole("button", { name: "动物", exact: true }).click();
  await page.locator('[data-testid="target-card"][data-family="duck"]').click();
  const small = page.locator('[data-testid="target-variant"][data-model="duck-small"]');
  if (await small.count()) await small.click();
  await el("target-result").waitFor();
}

try {
  await page.route("**/recognize", route => route.abort());
  await page.goto(process.env.WEB_URL || "http://127.0.0.1:5375/");
  await el("nav-inventory").click();
  for (const [kind, part, colour, count] of stock) {
    await el("inventory-add").click();
    await el("part-picker").getByRole("button", { name: kind, exact: true }).click();
    await el("pick-" + part).click();
    await el("colour-" + colour).click();
    for (let i = 1; i < count; i++) await page.getByRole("button", { name: "多一块" }).click();
    await el("add-confirm").click();
    await el("add-sheet").waitFor({state:"detached"});
  }
  assert.match(await page.locator(".rv-stock-summary").innerText(), /12/);
  async function checkAlternate(scope) {
    assert.equal(await scope.locator(".brick-badge-alternate").innerText(), "换个颜色也能拼");
    assert.equal(await scope.getByTestId("fixed-colour-note").innerText(), "想和图上一样：再找 黑色 1×1 圆薄板 ×1");
  }

  await el("nav-home").click();
  await el("take-photo").click();
  if (await el("agree").isVisible()) await el("agree").click();
  await el("last-inventory").click();
  for (const screen of ["results", "plans"]) {
    if (screen === "plans") {
      const route = new URL(page.url());
      route.hash = "plans";
      await page.goto(route.href);
      await page.reload();
    }
    const rail = el("ready-list");
    await page.getByRole("heading", { name: "马上能拼", exact: true }).waitFor();
    const duck = rail.locator('[data-plan="f:duck-small"]');
    await duck.waitFor();
    await duck.evaluate(e => e.scrollIntoView({ inline: "center", block: "nearest" }));
    await checkAlternate(duck);
    assert.equal(await page.locator('.rv-next-tier [data-plan="f:duck-small"], [data-testid="almost-list"] [data-plan="f:duck-small"]').count(), 0);
    if (screen === "plans") {
      await duck.click();
      await el("start-build").waitFor();
      await checkAlternate(page.locator(".kit-detail"));
      await el("back").click();
      await duck.evaluate(e => e.scrollIntoView({ inline: "center", block: "nearest" }));
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    const thumbnail = duck.locator(".rv-plan-picture img");
    await thumbnail.waitFor();
    await thumbnail.evaluate(img => img.decode());
    await shot(screen);
  }

  const home = new URL(page.url());
  home.hash = "home";
  await page.goto(home.href);
  await page.reload();
  await chooseDuck();
  await checkAlternate(el("target-result"));
  assert.equal(await el("target-action").innerText(), "开始拼");
  assert.equal(await page.locator(".rv-shortage").count(), 0);
  await shot("target");
  await el("target-action").click();
  await el("start-build").waitFor();
  await checkAlternate(page.locator(".kit-detail"));
  await el("detail-viewer").locator("canvas").waitFor();
  await page.waitForFunction(() => document.querySelectorAll(".kit-detail .thumb img").length >= 8);
  await page.waitForTimeout(400);
  await shot("detail");
  await el("back").click();

  // An uncertain black eye must not block starting with the red eye already in inventory.
  const saved = await page.evaluate(() => localStorage.getItem("pinsha-state-v1"));
  await page.evaluate(saved => {
    const s = JSON.parse(saved);
    const eye = { id: "pending-eye", part: "6141", colour: 0, uncertain: true, confidence: .45,
      bbox: [4, 4, 12, 12], polygon: [], candidates: [{ part: "6141", score: .45 }], colour_candidates: [{ colour: 0, score: .6 }] };
    localStorage.setItem("pinsha-state-v1", JSON.stringify({ ...s, recognition: {
      image: { width: 32, height: 32 }, crowded: false, detections: [eye], timings: {}, version: "browser-test",
    } }));
  }, saved);
  await page.reload();
  await el("target-result").waitFor();
  await checkAlternate(el("target-result"));
  assert.equal(await el("target-action").innerText(), "开始拼");
  assert.equal(await page.locator(".rv-shortage").count(), 0);
  // Without the red eye in stock, a photographed red 6141 can supply the last physical piece.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("pinsha-state-v1"));
    s.added = s.added.filter(row => !(row.part === "6141" && row.colour === 4));
    const eye = s.recognition.detections[0];
    eye.colour = 4;
    eye.colour_candidates = [{ colour: 4, score: .6 }];
    localStorage.setItem("pinsha-state-v1", JSON.stringify(s));
  });
  await page.reload();
  await el("target-result").waitFor();
  assert.equal(await el("target-action").innerText(), "先确认");
  await el("target-action").click();
  const candidate = el("target-candidate").first();
  assert.match(await candidate.innerText(), /红色/);
  await candidate.click();
  await checkAlternate(el("target-result"));
  assert.equal(await el("target-action").innerText(), "开始拼");
  await el("confirm-part-sheet").waitFor({state:"detached"});

  await page.evaluate(saved => localStorage.setItem("pinsha-state-v1", saved), saved);
  await page.reload();

  await page.getByRole("button", { name: "我的零件", exact: true }).click();
  const stockRow = el("inventory-item").filter({ has: blackEye() });
  await stockRow.getByRole("button", { name: /增加一块/ }).click();
  await el("nav-home").click();
  await chooseDuck();
  await el("target-result").locator(".brick-badge-ready").waitFor();
  assert.equal(await el("target-result").locator(".brick-badge-ready").innerText(), "能拼！");
  assert.equal(await el("target-result").getByTestId("fixed-colour-note").count(), 0);
  console.log("蓝色小黄鸭归入马上能拼，三处缺色说明一致，待确认候选不会阻止开始，补齐关键色后转绿。");
} finally {
  await browser.close();
}
