// node e2e/edit-photo.mjs <production build> [--baseline]
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect } from "@playwright/test";
import { webkit } from "playwright";
import { launchBrowser, serveBuild, touchInput } from "./ui-browser.mjs";

const directory = process.argv[2];
assert(directory);
const before = process.argv.includes("--baseline");
const output = path.resolve(process.env.UI_EVIDENCE_DIR ?? "evidence/ui/v10-u5/edit");
const phase = before ? "before" : "after";
const fixture = JSON.parse(await readFile("evidence/real/recognize-01-r1.json", "utf8"));
// U4's screenshot used d371 (20 × 18 source pixels). Larger real outlines, including d374 on the left edge,
// check the requested framing independently of that deliberately resolution-limited case.
const cases = ["d66", "d119", "d374", "d371"];
const rec = {
  ...fixture,
  detections: fixture.detections.filter((d) => cases.includes(d.id)),
};
const site = await serveBuild(directory);
const report = [];
await mkdir(output, { recursive: true });

async function openInventory(page) {
  await page.goto(site.url + "/samples/01.jpg");
  await page.evaluate(async (recognition) => {
    const bytes = await (await fetch("/samples/01.jpg")).arrayBuffer();
    await new Promise((resolve, reject) => {
      const request = indexedDB.open("pinsha", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("kv");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result,
          tx = db.transaction("kv", "readwrite");
        tx.objectStore("kv").put({ type: "image/jpeg", bytes }, "photo");
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
    });
    localStorage.setItem(
      "pinsha-state-v1",
      JSON.stringify({ screen: "inventory", consented: true, recognition }),
    );
  }, rec);
  await page.goto(site.url + "/?mock=1#inventory");
}

async function settle(panel) {
  await panel.evaluate(async (node) => {
    await new Promise(requestAnimationFrame);
    await Promise.allSettled(node.getAnimations().map((animation) => animation.finished));
  });
}

async function visibleThumbsReady(page) {
  await page.waitForFunction(() => {
    const icons = [...document.querySelectorAll('[data-testid="edit-sheet"] .part-grid .thumb')].filter(
      (node) => {
        const r = node.getBoundingClientRect();
        return r.width > 0 && node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      },
    );
    return icons.length > 0 && icons.every((node) => node.querySelector("img")?.naturalWidth > 0);
  });
}

async function inspect(page) {
  return page.getByTestId("edit-crop").evaluate(async (svg) => {
    const img = svg.querySelector("image"),
      outline = svg.querySelector("polygon.hl");
    const pixels = new Image();
    pixels.src = img.getAttribute("href");
    await pixels.decode();
    const projection = outline.getScreenCTM();
    const points = Array.from(outline.points, (p) => p.matrixTransform(projection));
    const xs = points.map((p) => p.x),
      ys = points.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const r = svg.getBoundingClientRect();
    const imageTransform = img.getScreenCTM();
    const scale =
      (Math.hypot(imageTransform.a, imageTransform.b) * img.width.baseVal.value) / pixels.naturalWidth;
    const sheet = svg.closest(".sheet");
    const visible = (button) => {
      const b = button.getBoundingClientRect();
      const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      return b.top >= 0 && b.bottom <= innerHeight + 0.5 && button.contains(hit);
    };
    const tabs = [...sheet.querySelectorAll("button")].filter((b) =>
      ["换形状", "换颜色"].includes(b.textContent.trim()),
    );
    const save = sheet.querySelector('[data-testid="edit-save"]');
    return {
      photoWidth: r.width,
      photoHeight: r.height,
      targetWidth: x1 - x0,
      targetHeight: y1 - y0,
      widthShare: (x1 - x0) / r.width,
      centerOffset: [(x0 + x1) / 2 - r.x - r.width / 2, (y0 + y1) / 2 - r.y - r.height / 2],
      sourcePixels: pixels.naturalWidth,
      physicalPixelsPerSourcePixel: scale * devicePixelRatio,
      outlineVisible: getComputedStyle(outline).stroke !== "none" && +getComputedStyle(outline).opacity > 0,
      outlineInPhoto: x0 >= r.left - 1 && x1 <= r.right + 1 && y0 >= r.top - 1 && y1 <= r.bottom + 1,
      bothTabsHit: tabs.length === 2 && tabs.every(visible),
      saveHit: visible(save),
      saveBottom: save.getBoundingClientRect().bottom,
      visibleChoices: [...sheet.querySelectorAll(".part-grid button,.swatches button")].filter(visible)
        .length,
      outerScroll: document.scrollingElement.scrollTop,
      sheetScroll: sheet.querySelector(".sheet-body").scrollTop,
    };
  });
}

async function viewFullScreen(page, engine, width) {
  const open = page.getByTestId("edit-photo-expand"),
    stage = page.getByTestId("edit-photo-fullscreen");
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("pinsha-state-v1")).edits);
  const oldEdits = await saved();
  await open.click();
  const zoom = stage.getByTestId("edit-zoom");
  await zoom.waitFor();
  await settle(stage);
  await zoom
    .locator("image")
    .first()
    .evaluate(async (node) => {
      const image = new Image();
      image.src = node.getAttribute("href");
      await image.decode();
    });
  const svgBox = await zoom.boundingBox();
  assert(svgBox.width > width * 0.85);
  const frame = await stage.boundingBox();
  assert(frame.height >= page.viewportSize().height - 2);
  const highlight = await zoom.locator("polygon.hl").boundingBox();
  assert(highlight.width > 0 && highlight.x >= svgBox.x - 1 && highlight.y >= svgBox.y - 1);
  assert(
    highlight.x + highlight.width <= svgBox.x + svgBox.width + 1 &&
      highlight.y + highlight.height <= svgBox.y + svgBox.height + 1,
  );
  if (width === 375)
    await page.screenshot({
      path: path.join(output, phase + "-fullscreen-" + engine + "-" + width + ".png"),
      scale: "css",
    });
  let pinch;
  if (width < 700) {
    const touch = await touchInput(page, engine);
    const camera = () => zoom.evaluate((svg) => svg.viewBox.baseVal.width);
    const w0 = await camera();
    const x = Math.round(svgBox.x + svgBox.width * 0.5),
      y = Math.round(svgBox.y + svgBox.height * 0.48);
    const contacts = (dx) => [
      { x: x - dx, y, id: 1 },
      { x: x + dx, y, id: 2 },
    ];
    // A small source may open at its fidelity cap. Pinch out to see more context first.
    await touch("touchStart", contacts(52));
    for (const dx of [45, 38, 31, 25, 19]) await touch("touchMove", contacts(dx));
    await touch("touchEnd");
    const out = await camera();
    assert(out > w0 * 1.15, "pinch must reveal the surrounding photo");
    await touch("touchStart", contacts(19));
    for (const dx of [24, 30, 36, 45, 55]) await touch("touchMove", contacts(dx));
    await touch("touchEnd");
    const w1 = await camera();
    assert(w1 < out * 0.85, "two fingers must zoom the edit photo: " + [w0, out, w1]);
    pinch = [w0, out, w1];
    const origin = () => zoom.evaluate((svg) => [svg.viewBox.baseVal.x, svg.viewBox.baseVal.y]);
    const at = await origin();
    await touch("touchStart", [{ x, y, id: 3 }]);
    for (let i = 1; i <= 5; i++) await touch("touchMove", [{ x: x + i * 5, y: y + i * 4, id: 3 }]);
    await touch("touchEnd");
    assert.notDeepEqual(await origin(), at, "single finger must pan the edit photo");
  }
  await page.evaluate(() => history.back());
  await stage.waitFor({ state: "detached" });
  await expect(page.getByTestId("edit-save")).toHaveText("保存");
  assert(await page.evaluate(() => document.documentElement.classList.contains("modal-scroll-lock")));
  await open.click();
  await stage.getByTestId("sheet-close").click();
  await stage.waitFor({ state: "detached" });
  assert.deepEqual(await saved(), oldEdits, "opening or closing the viewer must not commit the draft");
  return {
    width: frame.width,
    height: frame.height,
    pinch,
    backToDraft: true,
    closeToDraft: true,
  };
}

async function run(browser, engine, width, height) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 700,
    hasTouch: width < 700,
    deviceScaleFactor: width < 700 ? 2 : 1,
    reducedMotion: width === 375 ? "no-preference" : "reduce",
    locale: "zh-CN",
  });
  try {
    const page = await context.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/recognize", (route) => {
      errors.push("Unexpected recognition request");
      return route.abort();
    });
    await openInventory(page);
    for (const id of cases) {
      const detection = rec.detections.find((d) => d.id === id);
      const name = engine + "-" + width + "-" + id;
      const capture =
        id === "d66" ||
        (width === 375 && (id === "d371" || (!before && engine === "chromium" && id === "d374")));
      await page.getByTestId("inventory-tab-" + (detection.part === "other" ? "unknown" : "missing")).click();
      await page.locator('[data-testid="inventory-detection"][data-detection="' + id + '"]').click();
      const crop = page.getByTestId("edit-crop");
      await crop.locator("image").waitFor();
      await settle(page.getByTestId("edit-sheet"));
      if (capture) await visibleThumbsReady(page);
      if (!before && id === "d66" && width === 375) {
        await crop.locator("image").evaluate(async (image) => {
          const photo = new Image();
          photo.src = image.getAttribute("href");
          await photo.decode();
        });
        await page.screenshot({ path: path.join(output, "open-" + name + ".png"), scale: "css" });
      }
      const shape = page.getByTestId("part-picker").locator(".part-grid button").first();
      await shape.click();
      await expect(page.getByTestId("edit-save")).toHaveText("保存");
      if (capture) {
        await page.waitForFunction(() => document.querySelector(".edit-current .thumb img")?.naturalWidth);
      }
      const measured = await inspect(page);
      if (!before) {
        assert(
          measured.photoHeight >= 180 && Math.abs(measured.photoHeight - measured.photoWidth) < 12,
          JSON.stringify(measured),
        );
        assert(
          measured.physicalPixelsPerSourcePixel <= 2.01 && measured.outlineVisible && measured.outlineInPhoto,
          JSON.stringify(measured),
        );
        assert(
          measured.saveHit && measured.bothTabsHit && measured.visibleChoices > 0,
          JSON.stringify(measured),
        );
        assert.equal(measured.outerScroll, 0);
        if (id !== "d371") {
          assert(measured.widthShare >= 0.4 - 0.00005, JSON.stringify({ id, ...measured }));
          assert(
            measured.centerOffset.every((delta) => Math.abs(delta) <= 3),
            JSON.stringify({ id, ...measured }),
          );
        } else {
          // The photographed target is only 20 px wide. A 40% crop here would break the U4 fidelity cap.
          assert(measured.widthShare < 0.4);
          assert(await page.getByText("原图细节有限", { exact: false }).isVisible());
        }
      }
      if (capture)
        await page.screenshot({
          path: path.join(output, phase + "-edit-" + name + ".png"),
          scale: "css",
        });
      const row = {
        engine,
        width,
        height,
        id,
        sourceBox: detection.bbox,
        ...measured,
      };
      if (!before && id === "d66") {
        row.fullscreen = await viewFullScreen(page, engine, width);
        await page.getByRole("button", { name: "换颜色", exact: true }).click();
        const swatch = page.getByTestId("colour-picker").locator("button").last();
        const pinned = await crop.boundingBox();
        await swatch.scrollIntoViewIfNeeded();
        row.pickerScroll = await page.locator(".rv-edit-choices").evaluate(node => ({
          offset: node.scrollTop, range: node.scrollHeight - node.clientHeight,
        }));
        if (height === 667 && row.pickerScroll.range > 0) assert(row.pickerScroll.offset > 0);
        assert.deepEqual(await crop.boundingBox(), pinned);
        await swatch.click();
        const colourLayout = await inspect(page);
        assert(colourLayout.visibleChoices > 0 && colourLayout.saveHit && colourLayout.bothTabsHit);
        assert.equal(colourLayout.saveBottom, measured.saveBottom);
        await page.getByTestId("edit-save").click();
        await page.getByTestId("edit-sheet").waitFor({ state: "detached" });
        const edit = await page.evaluate(
          (id) => JSON.parse(localStorage.getItem("pinsha-state-v1")).edits[id],
          id,
        );
        assert(edit.confirmed && edit.part && typeof edit.colour === "number");
        row.colourSelectionAndSave = true;
      } else await page.getByTestId("edit-sheet").getByTestId("sheet-close").click();
      await page.getByTestId("edit-sheet").waitFor({ state: "detached" });
      report.push(row);
      console.log(phase, name, measured.photoWidth, measured.photoHeight, measured.widthShare);
    }
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}
try {
  for (const engine of ["chromium", "webkit"]) {
    const browser = engine === "chromium" ? await launchBrowser() : await webkit.launch();
    try {
      for (const [w, h] of engine === "chromium"
        ? [
            [375, 667],
            [390, 844],
            [1280, 800],
          ]
        : [[375, 667]])
        await run(browser, engine, w, h);
    } finally {
      await browser.close();
    }
  }
  await writeFile(path.join(output, phase + ".json"), JSON.stringify(report, null, 2) + "\n");
} finally {
  site.close();
}
