// Serve a production build on a private port, then run: node e2e/dialog-motion.mjs after http://127.0.0.1:5575
import assert from "node:assert/strict";
import { uiEvidenceDir } from "./ui-browser.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const [phase = "after", base = "http://127.0.0.1:5575"] = process.argv.slice(2);
assert.ok(["before", "after"].includes(phase));
const after = phase === "after";
const dir = uiEvidenceDir;
await fs.mkdir(dir, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: [
  "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-gpu-rasterization",
] });
const context = await browser.newContext({ viewport: { width: 390, height: 640 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
const page = await context.newPage();
const client = await context.newCDPSession(page);
const errors = [];
page.on("pageerror", e => errors.push(e.message));
let realRequests = 0;
await context.route("**/recognize", route => { realRequests++; return route.abort(); });
const by = name => page.getByTestId(name);
const wait = ms => page.waitForTimeout(ms);
const result = { phase, viewport: "390×640 CSS px", realRequests: 0 };
const scrollY = () => page.evaluate(() => window.scrollY);
const capture = name => page.screenshot({ path: path.join(dir, name) });
const style = () => page.evaluate(() => ({
  overflow: getComputedStyle(document.body).overflowY,
  rootOverflow: getComputedStyle(document.documentElement).overflowY,
  sheetOverscroll: getComputedStyle(document.querySelector(".sheet-body")).overscrollBehaviorY,
  modal: Boolean(document.querySelector("dialog:modal")),
}));

async function measureExit(button, container) {
  await page.evaluate(({ button, container }) => {
    window.measuredExit = null;
    const node = document.querySelector(container);
    document.querySelector(button).addEventListener("click", () => {
      const start = performance.now();
      const observer = new MutationObserver(() => {
        if (node.isConnected) return;
        observer.disconnect();
        window.measuredExit = Math.round((performance.now() - start) * 10) / 10;
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }, { once: true, capture: true });
  }, { button, container });
  await page.locator(button).first().click();
  await page.waitForFunction(() => window.measuredExit !== null);
  return page.evaluate(() => window.measuredExit);
}
const sheetSelector = ".sheet-backdrop";
// Observe actual composited styles from first paint through the resting frame.
async function watchEntrance(selector) {
  await page.evaluate(selector => {
    window.enterFrames = [];
    const observer = new MutationObserver(() => {
      const node = document.querySelector(selector);
      if (!node) return;
      observer.disconnect();
      const dialog = node.closest("dialog") ?? node;
      const start = performance.now();
      function frame() {
        const t = getComputedStyle(node).transform;
        const matrix = t === "none" ? new DOMMatrix() : new DOMMatrix(t);
        window.enterFrames.push({ dy: Math.round(matrix.m42), scale: +matrix.a.toFixed(3),
          backdrop: +getComputedStyle(dialog, "::backdrop").opacity });
        if (performance.now() - start < 320) requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }, selector);
}
async function entrance() {
  await page.waitForFunction(() => window.enterFrames.length >= 3 && window.enterFrames.at(-1).dy === 0
    && window.enterFrames.at(-1).backdrop === 1);
  return page.evaluate(() => ({
    maxOffsetPx: Math.max(...window.enterFrames.map(f => f.dy)),
    minBackdropOpacity: Math.min(...window.enterFrames.map(f => f.backdrop)),
    minScale: Math.min(...window.enterFrames.map(f => f.scale)),
    settled: window.enterFrames.at(-1),
  }));
}
async function pull(distance, snapback = false, flick = false) {
  const box = await page.locator(".sheet-head").boundingBox();
  const x = Math.round(box.x + box.width * .5);
  const start = Math.round(box.y + 15);
  const touch = (type, y) => client.send("Input.dispatchTouchEvent", { type, touchPoints: y == null ? [] : [{ x, y, id: 7 }] });
  await touch("touchStart", start);
  const steps = flick ? 1 : 5;
  for (let i = 1; i <= steps; i++) {
    await touch("touchMove", start + Math.round(distance * i / steps));
    if (!flick) await wait(18);
  }
  const shift = await page.locator(".sheet").evaluate(e => {
    const t = getComputedStyle(e).transform;
    return t === "none" ? 0 : Math.round(new DOMMatrix(t).m42);
  });
  if (snapback) await wait(120);
  await touch("touchEnd");
  return shift;
}
try {
  await page.goto(base + "/?mock=1");
  await by("entry-box").click();
  const variantsCard = by("target-card").filter({ has: page.locator(".entry-variants") }).first();
  const open = async () => {
    await variantsCard.click();
    await by("target-variants").waitFor();
    await wait(310);
  };
  if (after) await watchEntrance(".sheet");
  await open();
  result.open = await style();
  if (after) {
    result.sheetEntrance = await entrance();
    assert.ok(result.sheetEntrance.maxOffsetPx > 30 && result.sheetEntrance.minBackdropOpacity < .85);
  }
  if (after) await capture("sheet-phone.png");
  const originalScroll = await scrollY();
  const room = await page.evaluate(() => document.scrollingElement.scrollHeight - innerHeight - scrollY);
  assert.ok(room > 250, "scroll leakage needs a genuinely scrollable background");
  await page.mouse.move(180, 50);
  await page.mouse.wheel(0, 240);
  await wait(300);
  result.backgroundWheelDeltaPx = (await scrollY()) - originalScroll;
  result.clickExitMs = await measureExit('[data-testid="sheet-close"]', sheetSelector);
  if (after) {
    assert.equal(result.open.overflow, "hidden");
    assert.equal(result.open.sheetOverscroll, "contain");
    assert.equal(result.open.modal, true);
    assert.equal(result.backgroundWheelDeltaPx, 0);
    assert.ok(result.clickExitMs >= 185 && result.clickExitMs < 400);
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.testid), "target-card");
    await open();
    result.shortPullPx = await pull(43, true);
    await wait(300);
    result.afterSnapbackPx = await page.locator(".sheet").evaluate(e => new DOMMatrix(getComputedStyle(e).transform).m42);
    assert.ok(result.shortPullPx >= 40);
    assert.equal(result.afterSnapbackPx, 0);
    result.fullPullPx = await pull(106);
    await page.locator(sheetSelector).waitFor({ state: "detached" });
    assert.ok(result.fullPullPx >= 100);
    await open();
    result.fastFlickPx = await pull(62, false, true);
    await page.locator(sheetSelector).waitFor({ state: "detached" });
    await open();
    await page.mouse.click(180, 50);
    await page.locator(sheetSelector).waitFor({ state: "detached" });
    result.backdropDismissed = true;
    await open();
    result.variantNavigationExitMs = await measureExit('[data-testid="target-variant"]', sheetSelector);
    assert.ok(result.variantNavigationExitMs >= 185 && result.variantNavigationExitMs < 500);
  } else {
    await by("back").click();
    await by("take-photo").click();
  }

  if (after) {
    await watchEntrance(".entry-consent");
    assert.equal(await by("photo-consent").count(), 0);
    await by("pick-photo").click();
  }
  await by("photo-consent").waitFor();
  await wait(280);
  result.privacyOpen = await by("photo-consent").evaluate(e => ({
    nativeModal: e.matches(":modal"), overflow: getComputedStyle(document.body).overflowY,
    transition: getComputedStyle(e).transitionDuration, backdropTransition: getComputedStyle(e, "::backdrop").transitionDuration,
  }));
  if (after) {
    result.privacyEntrance = await entrance();
    assert.ok(result.privacyEntrance.minScale < 1 && result.privacyEntrance.minBackdropOpacity < .85);
    await capture("photo-consent-phone.png");
  }
  result.privacyExitMs = await measureExit(".entry-consent-links button:last-child", ".entry-consent");
  if (after) {
    assert.equal(result.privacyOpen.overflow, "hidden");
    assert.ok(result.privacyExitMs >= 185 && result.privacyExitMs < 400);
    await by("pick-photo").click();
    const fileEvent = page.waitForEvent("filechooser");
    await by("agree").click();
    const picker = await fileEvent;
    assert.equal(await picker.element().getAttribute("data-testid"), "file-input");
    await picker.setFiles([]);
    await by("photo-consent").waitFor({ state: "detached" });
    result.albumPickerOpenedAfterConsent = true;
    await by("back").click();
    await by("back").click();
    await by("nav-inventory").click();
    await by("inventory-add").click();
    const body = page.locator(".sheet-body");
    await wait(280);
    const scrollable = await body.evaluate(e => e.scrollHeight - e.clientHeight);
    assert.ok(scrollable > 200);
    await body.evaluate(e => { e.scrollTop = e.scrollHeight; });
    const before = await scrollY();
    await page.mouse.move(185, 430);
    await page.mouse.wheel(0, 330);
    await wait(250);
    result.scrollableSheet = { maxScroll: scrollable, backgroundDeltaAtEnd: (await scrollY()) - before };
    assert.equal(result.scrollableSheet.backgroundDeltaAtEnd, 0);
    await page.keyboard.press("Escape");
    await page.locator(sheetSelector).waitFor({ state: "detached" });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await by("inventory-add").click();
    result.reducedExitMs = await measureExit('[data-testid="sheet-close"]', sheetSelector);
    assert.ok(result.reducedExitMs < 60);
    result.lockReleased = await page.evaluate(() => !document.documentElement.classList.contains("modal-scroll-lock"));
    assert.ok(result.lockReleased);
    await by("inventory-add").click();
    await by("sheet-close").click();
    await page.locator(sheetSelector).waitFor({ state: "detached" });
    await by("nav-home").click();
    await by("take-photo").waitFor();
    result.reducedNavigationCompleted = true;
  }
  if (after) {
    const legacy = await browser.newPage({ viewport: { width: 390, height: 640 }, hasTouch: true, isMobile: true });
    await legacy.route("**/recognize", route => { realRequests++; return route.abort(); });
    await legacy.addInitScript(() => {
      for (const method of ["showModal", "close"]) {
        Object.defineProperty(HTMLDialogElement.prototype, method, { value: undefined });
      }
    });
    legacy.on("pageerror", e => errors.push(e.message));
    await legacy.goto(base + "/?mock=1");
    await legacy.getByTestId("nav-inventory").click();
    await legacy.getByTestId("inventory-add").click();
    const scrim = legacy.locator(".dialog-fallback-scrim");
    await scrim.waitFor();
    assert.equal(await legacy.evaluate(() => getComputedStyle(document.body).overflowY), "hidden");
    await legacy.keyboard.press("Escape");
    await scrim.waitFor({ state: "detached" });
    assert.equal(await legacy.evaluate(() => document.activeElement?.dataset.testid), "inventory-add");
    await legacy.getByTestId("nav-home").click();
    await legacy.getByTestId("take-photo").click();
    await legacy.getByTestId("pick-photo").click();
    await scrim.waitFor();
    const covered = await legacy.evaluate(() => document.elementFromPoint(30, 30)?.className);
    assert.equal(covered, "dialog-fallback-scrim");
    await legacy.getByRole("button", { name: "先不拍" }).click();
    await scrim.waitFor({ state: "detached" });
    assert.equal(await legacy.evaluate(() => document.documentElement.classList.contains("modal-scroll-lock")), false);
    result.missingNativeDialogMethods = { sheetEsc: true, privacyScrim: true, lockReleased: true, focusRestored: true };
    await legacy.close();

    const delayed = await browser.newPage({ viewport: { width: 390, height: 640 } });
    let releaseSettings;
    const held = new Promise(resolve => { releaseSettings = resolve; });
    await delayed.route(/\/Settings-[\w-]+\.js$/, async route => { await held; await route.continue(); });
    try {
      await delayed.goto(base);
      await delayed.getByTestId("take-photo").click();
      await delayed.getByTestId("pick-photo").click();
      await delayed.getByRole("button", { name: "看看隐私说明" }).click();
      await delayed.getByTestId("photo-consent").waitFor({ state: "detached", timeout: 1000 });
      assert.equal(await delayed.getByTestId("photo-guide").isVisible(), true);
      assert.equal(await delayed.evaluate(() => document.documentElement.classList.contains("modal-scroll-lock")), false);
      result.unlockedWhilePrivacyRoutePending = true;
    } finally {
      releaseSettings();
      await delayed.getByRole("heading", { name: "设置与隐私" }).waitFor();
      await delayed.close();
    }
  }
  result.realRequests = realRequests;
  assert.equal(realRequests, 0);
  assert.deepEqual(errors, []);
  await fs.writeFile(path.join(dir, "dialogs-" + phase + ".json"), JSON.stringify(result, null, 2) + "\n");
  console.log(result);
} finally {
  await browser.close();
}
