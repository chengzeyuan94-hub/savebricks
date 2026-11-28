// Checks the return visit, current-group variants, button widths, and adaptive previews on production assets.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { uiEvidenceDir, launchBrowser, serveBuild } from "./ui-browser.mjs";

const out = uiEvidenceDir;
await mkdir(out, { recursive: true });
const catalog = JSON.parse(await readFile("web/public/library/index.json", "utf8"));
const tree = catalog.models.find(model => model.id === "apple-tree");
const browser = await launchBrowser();
const result = {};
async function fixture(site, width, height, patch = {}) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 600, isMobile: width < 600, locale: "zh-CN" });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/recognize", route => { errors.push("Unexpected recognition request"); return route.abort(); });
  await page.addInitScript(state => localStorage.setItem("pinsha-state-v1", JSON.stringify(state)), {
    screen: "home", consented: true, added: tree.partsList, edits: {}, consumedDetections: [], consumedAdded: [], works: [], ...patch,
  });
  return { page, open: () => page.goto(site.url + "/?mock=1"), close: async () => { await page.close(); assert.deepEqual(errors, []); } };
}
async function home(site, width, height, current) {
  const { page, open, close } = await fixture(site, width, height);
  try {
    await open();
    await page.getByTestId("last-inventory").waitFor();
    const last = page.locator(".entry-home .footer");
    await last.scrollIntoViewIfNeeded();
    const bounds = await last.evaluate(el => {
      const frame = document.querySelector(".route-frame"), nav = document.querySelector(".main-nav");
      const scroll = getComputedStyle(frame).overflowY === "auto" ? frame : document.scrollingElement;
      scroll.scrollTop = scroll.scrollHeight;
      const y = node => Math.round(node.getBoundingClientRect().bottom);
      return { scrollBottom: y(scroll === frame ? frame : document.documentElement), lastContentBottom: y(el),
        navTop: Math.round(nav.getBoundingClientRect().top), isolatedScroll: scroll === frame,
        overflowX: document.documentElement.scrollWidth - innerWidth, available: document.querySelector('[data-testid="last-inventory"]').textContent.trim() };
    });
    if (current) {
      assert.ok(bounds.scrollBottom <= bounds.navTop && bounds.lastContentBottom <= bounds.navTop, JSON.stringify(bounds));
      assert.equal(bounds.overflowX, 0);
      await page.screenshot({ path: out + "/home-" + width + ".png" });
    }
    return bounds;
  } finally { await close(); }
}
async function targets(site, current) {
  const { page, open, close } = await fixture(site, 390, 844);
  try {
    await open();
    const id = name => page.getByTestId(name);
    await id("last-inventory").click();
    await page.getByRole("button", { name: "植物", exact: true }).click();
    const treeCard = page.locator('[data-model="apple-tree"]');
    await treeCard.waitFor();
    const ready = await treeCard.locator(".entry-stock-badge").allTextContents();
    const missing = await page.locator(".entry-stock-badge").allTextContents();
    if (current) {
      assert.deepEqual(ready, ["能拼！"]);
      assert.ok(missing.some(t => /^差 [1-9]\d* 块$/.test(t)));
      await page.screenshot({ path: out + "/reuse-target.png" });
    }
    await page.getByRole("button", { name: "建筑", exact: true }).click();
    await page.locator('[data-family="house"]').click();
    const houseVariants = await id("target-variant").evaluateAll(nodes => nodes.map(el => el.dataset.model).sort());
    assert.deepEqual(houseVariants, ["house-big", "house-small"]);
    await id("sheet-close").click();
    await id("target-variants").waitFor({ state: "detached" });
    await id("category-box").click();
    await page.locator('[data-family="box-solid"]').click();
    await page.waitForFunction(() => document.body.dataset.screen === "results" || document.querySelector('[data-testid="target-variants"]'));
    const singleInGroup = await page.evaluate(() => ({ screen: document.body.dataset.screen, dialog: !!document.querySelector('[data-testid="target-variants"]'),
      selected: JSON.parse(localStorage.getItem("pinsha-state-v1")).target?.planId }));
    if (current) assert.deepEqual(singleInGroup, {screen:"results", dialog:false, selected:"box-small-solid"});
    if (singleInGroup.dialog) await page.locator('[data-testid="target-variant"][data-model="box-small-solid"]').click();
    const viewParts = page.getByRole("button", { name: "查看我的零件", exact:true });
    await viewParts.waitFor();
    const resultWidth = await viewParts.evaluate(el => [el.offsetWidth, el.parentElement.clientWidth]);
    if (current) assert.equal(resultWidth[0], resultWidth[1]);
    return { ready, labels:missing, houseVariants, singleInGroup, resultWidth };
  } finally { await close(); }
}
async function addSheet(site, current) {
  const { page, open, close } = await fixture(site, 375, 667);
  try {
    await open();
    await page.getByTestId("nav-inventory").click();
    await page.getByTestId("inventory-add").click();
    const btn = page.getByTestId("add-confirm"); await btn.waitFor();
    await page.locator(".sheet").evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
    const style = await btn.evaluate(el => {
      const holder = el.parentElement, css = getComputedStyle(holder);
      return { button: Math.round(el.getBoundingClientRect().width), content: Math.round(holder.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)),
        footer: css.backgroundColor, panel: getComputedStyle(el.closest(".sheet")).backgroundColor };
    });
    if (current) { assert.ok(Math.abs(style.button - style.content) <= 1); assert.equal(style.footer, style.panel); }
    return style;
  } finally { await close(); }
}
async function previews(site, current) {
  const { page, open, close } = await fixture(site, 390, 844, { screen:"plans", added:[{ part:"3004", colour:4, count:12 }] });
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let held = 0;
  await page.route(/\/assets\/thumbs-[^/]+\.js$/, async route => { held++; await gate; await route.continue().catch(() => {}); });
  try {
    await open();
    const cards = ["house-shell", "stairs"].map(id => page.locator('[data-plan="a:' + id + '"]'));
    const visible = async card => card.evaluate(el => {
      const img = el.querySelector("img");
      return img?.complete && img.naturalWidth > 0 ? (img.src.startsWith("data:image/svg") ? "svg" :
        img.src.startsWith("data:image/webp") ? "webp" : "image") : "placeholder";
    });
    const stalled = [];
    for (const card of cards) {
      await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(350);
      stalled.push(await visible(card));
    }
    assert.ok(held > 0, "The WebGL thumbnail module must really be held back");
    if (current) assert.deepEqual(stalled, ["svg", "svg"]);
    release();
    const upgraded = [];
    for (const card of cards) {
      await card.scrollIntoViewIfNeeded();
      await card.locator('img[src^="data:image/webp"]').evaluate(el => el.decode());
      upgraded.push(await visible(card));
    }
    assert.deepEqual(upgraded,["webp","webp"]);
    if (current) await page.screenshot({ path: out + "/adaptive-plans.png" });
    return { whileRendererDelayed:stalled, afterRendererAvailable:upgraded };
  } finally { release(); await close(); }
}
try {
  for (const [name, dir] of [["baseline", process.argv[3]], ["current", process.argv[2] ?? "web/dist"]]) {
    if (!dir) continue;
    const current = name === "current", site = await serveBuild(dir);
    try {
      const homes = {};
      for (const [w,h] of [[390,844],[375,667],[1280,800]]) homes[w] = await home(site,w,h,current);
      result[name] = { homes, targets:await targets(site,current), wide:await addSheet(site,current), previews:await previews(site,current) };
      console.log(name, JSON.stringify(result[name]));
    } finally { site.close(); }
  }
  await writeFile(out + "/library-usability.json", JSON.stringify(result,null,2) + "\n");
} finally { await browser.close(); }
