// Production builds on independent loopback servers; all recognition uses local fixtures or ?mock=1.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { webkit } from "playwright";
import { expect } from "@playwright/test";
import { launchBrowser, serveBuild } from "./ui-browser.mjs";

const out = path.resolve(process.env.UI_EVIDENCE_DIR ?? "evidence/ui/v10-u4");
const sample = JSON.parse(await readFile("evidence/real/recognize-01-r1.json"));
const recognition = {
  ...sample,
  detections: ["d130", "d371", "d97", "d52"].map((id) => sample.detections.find((d) => d.id === id))
};
const added = [
  ["6141", 0, 2],
  ["3003", 14, 1],
  ["3022", 25, 1],
  ["3069", 14, 1]
].map(([part, colour, count]) => ({ part, colour, count }));
const duckStock = JSON.parse(await readFile("web/public/library/index.json")).models.find(
  (model) => model.id === "duck-small"
).partsList;
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("pinsha-state-v1")));
await mkdir(out, { recursive: true });

async function seed(page, url) {
  await page.goto(url + "/samples/01.jpg");
  await page.evaluate(
    async ({ recognition, added }) => {
      const bytes = await (await fetch("/samples/01.jpg")).arrayBuffer();
      const db = await new Promise((resolve, reject) => {
        const r = indexedDB.open("pinsha", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("kv");
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      await new Promise((resolve, reject) => {
        const tx = db.transaction("kv", "readwrite");
        tx.objectStore("kv").put({ type: "image/jpeg", bytes }, "photo");
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      localStorage.setItem(
        "pinsha-state-v1",
        JSON.stringify({
          screen: "results",
          recognition,
          added,
          target: { category: "toy", planId: "duck-small" },
          edits: {},
          consumedDetections: [],
          consumedAdded: [],
          works: [],
          consented: true
        })
      );
    },
    { recognition, added }
  );
  await page.goto(url + "/?mock=1");
}
async function cropInfo(page) {
  return page.getByTestId("edit-crop").evaluate(async (svg) => {
    const image = svg.querySelector("image"),
      photo = new Image();
    photo.src = image.getAttribute("href");
    await photo.decode();
    const box = svg.viewBox.baseVal,
      hit = svg.querySelector("polygon.hl");
    const sourcePerUnit = photo.naturalWidth / image.width.baseVal.value;
    const displayPixelsPerSourcePixel =
      (Math.min(svg.clientWidth / box.width, svg.clientHeight / box.height) * devicePixelRatio) / sourcePerUnit;
    const rect = hit.getBBox();
    if (
      Math.max(0, rect.x) < box.x - 0.1 ||
      Math.max(0, rect.y) < box.y - 0.1 ||
      Math.min(image.width.baseVal.value, rect.x + rect.width) > box.x + box.width + 0.1 ||
      Math.min(image.height.baseVal.value, rect.y + rect.height) > box.y + box.height + 0.1
    )
      throw new Error(
        "Detection outline outside edit crop: " +
          JSON.stringify({
            rect: [rect.x, rect.y, rect.width, rect.height],
            box: [box.x, box.y, box.width, box.height]
          })
      );
    return {
      sourceWidth: photo.naturalWidth,
      sourceHeight: photo.naturalHeight,
      frameWidth: image.width.baseVal.value,
      cropWidth: +box.width.toFixed(1),
      displayPixelsPerSourcePixel: +displayPixelsPerSourcePixel.toFixed(2),
      dpr: devicePixelRatio
    };
  });
}
async function adjacentStatuses(page, url, current) {
  const alternate = duckStock
    .map((row) => ({ ...row, count: row.count - (row.part === "6141" ? 1 : 0) }))
    .concat({ part: "6141", colour: 4, count: 1 });
  const measured = {};
  const inspect = (locator) =>
    locator.evaluate((n) => {
      const css = getComputedStyle(n);
      return {
        text: n.textContent.trim(),
        border: css.borderTopWidth,
        background: css.backgroundColor,
        shadow: css.boxShadow
      };
    });
  for (const [tone, inventory] of [
    ["missing", []],
    ["ready", duckStock],
    ["alternate", alternate]
  ]) {
    await page.goto(url + "/samples/01.jpg");
    await page.evaluate(
      (added) =>
        localStorage.setItem(
          "pinsha-state-v1",
          JSON.stringify({
            screen: "results",
            consented: true,
            added,
            edits: {},
            consumedDetections: [],
            consumedAdded: [],
            works: [],
            target: { category: "toy", planId: "duck-small" }
          })
        ),
      inventory
    );
    await page.goto(url + "/?mock=1");
    measured[tone] = await inspect(page.getByTestId("target-result").locator(".brick-badge-" + tone));
    if (tone === "alternate") {
      await page.getByTestId("target-action").click();
      measured.detail = await inspect(page.locator(".kit-alternate-colour .brick-badge"));
    }
  }
  if (current)
    for (const state of Object.values(measured)) {
      assert.equal(state.background, "rgba(0, 0, 0, 0)");
      assert.equal(state.border, "0px");
      assert.equal(state.shadow, "none");
    }
  return measured;
}
async function newPhoto(page, url, measured, width, height) {
  await page.goto(url + "/samples/01.jpg");
  await page.evaluate(() => localStorage.removeItem("pinsha-state-v1"));
  await page.goto(url + "/?mock=1");
  await page.getByTestId("take-photo").click();
  await page.getByTestId("pick-photo").click();
  const fixture = await page.evaluate(
    ({ width, height }) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const g = canvas.getContext("2d");
      g.fillStyle = "#a87847";
      g.fillRect(0, 0, width, height);
      for (let i = 0; i < 80; i++) {
        g.fillStyle = i % 2 ? "#e7c08a" : "#f0d37a";
        g.fillRect((i * 47) % 2800, (i * 89) % 2100, 120, 56);
      }
      return canvas.toDataURL("image/jpeg", 0.87).split(",")[1];
    },
    { width, height }
  );
  const chooser = page.waitForEvent("filechooser");
  await page.getByTestId("agree").click();
  await (
    await chooser
  ).setFiles({ name: "resolution-chart.jpg", mimeType: "image/jpeg", buffer: Buffer.from(fixture, "base64") });
  await page.getByTestId("organize-inventory").click();
  const open = async () => {
    await page.getByTestId("inventory-tab-missing").click();
    await page.getByTestId("inventory-detection").first().click();
    await page.getByTestId("edit-crop").waitFor();
  };
  await open();
  await expect.poll(async () => (await cropInfo(page)).sourceWidth).toBe(width);
  measured.currentVisit = await cropInfo(page);
  assert.equal(measured.currentVisit.sourceWidth, width);
  assert(measured.currentVisit.displayPixelsPerSourcePixel <= 2.01, JSON.stringify(measured.currentVisit));
  if (width <= 2048) return;
  // The HTML decoder may accept a format that the SVG image element cannot display.
  await page.locator('[data-testid="edit-crop"] image').dispatchEvent("error");
  await expect.poll(async () => (await cropInfo(page)).sourceWidth).toBe(2048);
  measured.svgDecodeFailure = await cropInfo(page);
  await page.getByTestId("edit-save").click();
  await page.getByTestId("edit-sheet").waitFor({ state: "detached" });
  await page.reload();
  await open();
  measured.afterReload = await cropInfo(page);
  assert.equal(measured.afterReload.sourceWidth, 2048);
  assert(measured.afterReload.displayPixelsPerSourcePixel <= 2.01);
}
async function exercise(browser, url, engine, width, height, phase) {
  const current = phase === "current",
    mobile = width < 700,
    name = engine + "-" + width;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
    locale: "zh-CN"
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const el = (id) => page.getByTestId(id);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/recognize", (route) => {
      errors.push("Unexpected recognition request");
      return route.abort();
    });
    const report = { phase, engine, width, height };
    async function snapshot(prefix) {
      const sheet = page.locator("dialog[open] .sheet");
      await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
      const fill = prefix === "review" ? ".review-group h3 .thumb" : ".part-grid .thumb";
      await page.waitForFunction(
        (sel) =>
          [...document.querySelectorAll(sel)]
            .filter((n) => {
              const r = n.getBoundingClientRect(),
                b = n.closest(".sheet-body").getBoundingClientRect();
              return r.bottom > b.top && r.top < b.bottom;
            })
            .every((n) => n.querySelector("img")?.naturalWidth),
        fill
      );
      if (current || (width === 375 && engine === "chromium"))
        await page.screenshot({ path: path.join(out, phase + "-" + prefix + "-" + name + ".png"), scale: "css" });
    }
    await seed(page, url);
    await el("target-action").click();
    await el("confirm-batch").waitFor();
    report.status = await page.locator(".rv-confirm-progress").evaluate((n) => {
      const s = getComputedStyle(n);
      return {
        text: n.textContent.trim(),
        background: s.backgroundColor,
        border: s.borderTopWidth,
        radius: s.borderTopLeftRadius,
        shadow: s.boxShadow,
        buttonLike: !!n.closest("button,[role=button]"),
        role: n.getAttribute("role")
      };
    });
    if (current) {
      assert.equal(await el("review-piece").count(), 3);
      assert.equal(await page.locator('[data-testid="review-piece"][data-detection="d97"]').count(), 0);
      assert.equal(report.status.background, "rgba(0, 0, 0, 0)");
      assert.equal(report.status.radius, "0px");
      assert.equal(report.status.border, "0px");
      assert.equal(report.status.shadow, "none");
      assert(!report.status.buttonLike);
      assert.equal(report.status.role, "status");
    }
    await snapshot("review");
    const rejected = await el("reject-piece").first().getAttribute("data-detection");
    await el("reject-piece").first().click();
    await el("sheet-close").click();
    await el("confirm-part-sheet").waitFor({ state: "detached" });
    await page.getByRole("button", { name: "我的零件", exact: true }).click();
    const openTab = async (id, det) => {
      await el("inventory-tab-" + id).click();
      await page.locator('[data-testid="inventory-detection"][data-detection="' + det + '"]').click();
      await el("edit-crop").waitFor();
    };
    await openTab("unknown", rejected);
    const original = (await stored(page)).edits;
    if (current) {
      assert.equal(await el("edit-save").innerText(), "完成");
      await el("edit-save").click();
    } else await el("sheet-close").click();
    await el("edit-sheet").waitFor({ state: "detached" });
    assert.deepEqual((await stored(page)).edits, original);
    const pending = recognition.detections.find((d) => d.id !== rejected);
    await openTab("missing", pending.id);
    await page.locator("dialog[open] .sheet").evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    report.crop = await cropInfo(page);
    if (current) {
      assert(report.crop.displayPixelsPerSourcePixel <= 2.01, JSON.stringify(report.crop));
      assert.equal(await el("edit-crop").locator("rect[mask]").count(), 1);
      assert.equal(
        await el("edit-crop")
          .locator("polygon.hl")
          .evaluate((n) => getComputedStyle(n).strokeWidth),
        "1px"
      );
    }
    report.untouched = { label: await el("edit-save").innerText(), disabled: await el("edit-save").isDisabled() };
    if (current) {
      assert.deepEqual(report.untouched, { label: "完成", disabled: false });
      await el("edit-save").click();
      await el("edit-sheet").waitFor({ state: "detached" });
      assert.deepEqual((await stored(page)).edits, original);
      await openTab("missing", pending.id);
      // Colour alone cannot confirm the guessed mould.
      await page.getByRole("button", { name: "换颜色", exact: true }).click();
      await el("colour-14").click();
      assert(await el("edit-save").isDisabled());
      assert.equal(await el("edit-save").innerText(), "先选形状再保存");
      await el("sheet-close").click();
      await el("edit-sheet").waitFor({ state: "detached" });
      assert.deepEqual((await stored(page)).edits, original);
      await openTab("missing", pending.id);
    }
    const shape = el("pick-" + pending.part);
    for (const kind of await el("part-picker").locator(".tabs button").all()) {
      if (await shape.count()) break;
      await kind.click();
    }
    await shape.click();
    assert.equal(await el("edit-save").innerText(), "保存");
    const groupName =
      "修改" +
      (await page.locator(".edit-current .part-colour").innerText()).trim() +
      (await page.locator(".edit-current .part-name").innerText()).trim();
    report.actions = await el("edit-sheet").evaluate((s) => {
      const read = (id) => {
        const button = s.querySelector('[data-testid="' + id + '"]'),
          style = getComputedStyle(button),
          r = button.getBoundingClientRect();
        return {
          width: Math.round(r.width),
          height: Math.round(r.height),
          x: Math.round(r.x),
          background: style.backgroundColor,
          border: style.borderTopWidth,
          shadow: style.boxShadow
        };
      };
      return { save: read("edit-save"), del: read("delete") };
    });
    if (current) {
      const { save, del } = report.actions;
      assert(save.width > del.width * 1.8);
      assert(save.x > del.x);
      assert(save.height >= 48 && del.height >= 48 && del.width >= 48);
      assert.equal(del.background, "rgba(0, 0, 0, 0)");
      assert.equal(del.border, "0px");
      assert.equal(del.shadow, "none");
      assert.notEqual(save.background, del.background);
    }
    await snapshot("edit");
    await el("edit-save").click();
    await el("edit-sheet").waitFor({ state: "detached" });
    const confirmed = (await stored(page)).edits[pending.id];
    assert.equal(confirmed.part, pending.part);
    assert.equal(confirmed.confirmed, true);
    await el("inventory-tab-ready").click();
    const row = page.getByRole("button", { name: groupName, exact: true });
    await row.click();
    if (current) {
      assert.equal(await el("edit-save").innerText(), "完成");
      await el("edit-save").click();
      await el("edit-sheet").waitFor({ state: "detached" });
      assert.deepEqual((await stored(page)).edits[pending.id], confirmed);
      await row.click();
    }
    await el("delete").click();
    await page.getByRole("button", { name: "撤销", exact: true }).click();
    assert.deepEqual((await stored(page)).edits[pending.id], confirmed);
    assert.deepEqual((await stored(page)).edits[rejected], { noCandidate: true });
    report.confirmationAndUndo = true;
    report.adjacentStatuses = await adjacentStatuses(page, url, current);
    if (current && width === 375) {
      report.original = {};
      await newPhoto(page, url, report.original, 3072, 2304);
      report.panorama = {};
      await newPhoto(page, url, report.panorama, 2048, 80);
    }
    assert.deepEqual(errors, []);
    return report;
  } finally {
    await context.close();
  }
}
const results = [];
for (const [phase, dir] of [
  ["current", process.argv[2] ?? "web/dist"],
  ["baseline", process.argv[3]]
]) {
  if (!dir) continue;
  const server = await serveBuild(dir);
  try {
    for (const engine of ["chromium", "webkit"]) {
      const browser = await (engine === "webkit" ? webkit.launch() : launchBrowser());
      try {
        for (const [w, h] of engine === "webkit"
          ? [[375, 667]]
          : [
              [375, 667],
              [390, 844],
              [1280, 800]
            ]) {
          const report = await exercise(browser, server.url, engine, w, h, phase);
          results.push(report);
          console.log(JSON.stringify(report));
        }
      } finally {
        await browser.close();
      }
    }
  } finally {
    server.close();
  }
}
await writeFile(path.join(out, "modals.json"), JSON.stringify(results, null, 2) + "\n");
