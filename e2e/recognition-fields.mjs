// VITE_API=/replay npx vite build --config web/vite.config.ts --outDir /tmp/savebrick-u5-replay
// node e2e/recognition-fields.mjs /tmp/savebrick-u5-replay [--webkit]
// Optional fields are overlaid in memory; the original local upload and raw recording are never written.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect } from "@playwright/test";
import { webkit } from "playwright";
import { launchBrowser, serveBuild } from "./ui-browser.mjs";

const [directory, mode] = process.argv.slice(2);
assert(directory, "Pass a production build with VITE_API=/replay");
const engine = mode === "--webkit" ? "webkit" : "chromium";
const output = path.resolve(process.env.UI_EVIDENCE_DIR ?? "evidence/ui/v10-u5", "recognition-fields");
const photo = path.resolve(".tmp/xhs/pile.jpg");
const raw = await readFile(".tmp/xhs/pile.json");
const original = JSON.parse(raw);
const ids = ["d110", "d4", "d9", "d31", "d64"];
const parts = new Map(ids.map(id => [id, original.detections.find(d => d.id === id).candidates[0].part]));
const model = {
  id: "recognition-fields-5", name: "回放图纸", category: "toy", difficulty: 1,
  image: "thumb/apple-tree.webp", steps: 1, pieces: parts.size,
  placements: [Array.from(parts.values(), (part, i) => ({part, colour: "any", x: i * 8, z: 0, layer: 0, rot: 0}))],
};

function responseFor(kind) {
  const rec = structuredClone(original);
  if (kind === "missing") return rec;
  if (kind === "present") {
    rec.quality = "low";
    rec.quality_reasons = ["screenshot_metadata"];
    // api/detection_payload.py moves ranked guesses to manual_candidates for these detections.
    for (const d of rec.detections) {
      d.background_risk = d.id === "d4" || d.id === "d110";
      if (d.background_risk) {
        d.manual_candidates = d.candidates;
        d.candidates = [];
        d.uncertain = true;
        d.confidence = Math.min(d.confidence, .49);
      }
    }
  } else {
    const empty = kind === "null";
    const malformedReasons = kind === "invalid-reasons";
    rec.quality = empty ? null : malformedReasons ? "low" : "future_quality";
    rec.quality_reasons = empty ? null : malformedReasons ? { unexpected: true } : ["future_reason"];
    for (const d of rec.detections) d.background_risk = empty ? null : "future_risk";
  }
  return rec;
}

const site = await serveBuild(directory);
const browser = engine === "webkit" ? await webkit.launch() : await launchBrowser();
const key = "pinsha-state-v1";
const rawId = id => id.split(":").at(-1);

async function run(kind) {
  const page = await browser.newPage({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true,
    reducedMotion: "reduce", locale: "zh-CN" });
  const el = id => page.getByTestId(id);
  const errors = [];
  const snapshot = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  page.on("pageerror", error => errors.push(error.message));
  let posts = 0;
  try {
    const rec = responseFor(kind);
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== site.url) {
        errors.push("Unexpected request to " + url.origin);
        return route.abort();
      }
      if (url.pathname === "/replay/recognize") {
        assert.equal(route.request().method(), "POST");
        posts++;
        return route.fulfill({json: rec});
      }
      if (url.pathname === "/library/index.json") return route.fulfill({json: {models: [model]}});
      if (url.pathname === "/library/adaptive.json") return route.fulfill({json: {families: []}});
      return route.continue();
    });
    await page.goto(site.url + "/samples/01.jpg");
    await page.evaluate(({key, planId}) => localStorage.setItem(key, JSON.stringify({
      screen: "photo-guide", consented: true, target: {category: "toy", planId},
    })), {key, planId: model.id});
    await page.goto(site.url + "/#photo-guide");
    const chooser = page.waitForEvent("filechooser");
    await el("pick-photo").click();
    await (await chooser).setFiles(photo);
    await expect(el("target-result")).toBeVisible();
    const present = kind === "present";
    await expect(el("photo-quality")).toContainText(present ? "截图里的零件" : "照片太小");
    const quality = await el("photo-quality").innerText();
    const initial = await snapshot();
    assert.equal(initial.recognition.detections.length, 333);
    if (kind === "missing" || present) {
      // The results view shows the drawing and quality message, never the private source photo.
      await expect(page.locator('image[href^="blob:"],img[src^="blob:"]')).toHaveCount(0);
      await expect.poll(() => el("target-result").locator(".model img").evaluate(img =>
        img.complete && img.naturalWidth > 0)).toBe(true);
      await page.screenshot({path: path.join(output, engine + "-" + kind + ".png"), scale: "css"});
    }
    await el("target-action").click();

    // d31 is a dark brown crop that now needs an individual decision, with or without
    // new response fields. d64 provides the third clear first guess on both UI versions.
    // d110 is the only automatically available 3039 in the unflagged recording.
    const group = el("review-piece");
    await expect(group).toHaveCount(present ? 2 : 3);
    const grouped = await group.evaluateAll(nodes => nodes.map(node => node.dataset.detection.split(":").at(-1)));
    assert.deepEqual([...grouped].sort(), (present ? ["d9", "d64"] : ["d4", "d9", "d64"]).sort());
    await el("confirm-batch").click();
    const single = [];
    const expectedSingle = present ? ["d110", "d31", "d4"] : ["d31"];
    for (let i = 0; i < expectedSingle.length; i++) {
      const ballot = el("single-review");
      await expect(ballot).toBeVisible();
      const id = rawId(await ballot.getAttribute("data-detection"));
      assert(expectedSingle.includes(id) && !single.includes(id), "Unexpected single ballot " + id);
      const detection = rec.detections.find(d => d.id === id);
      const ranked = (detection.background_risk === true ? detection.manual_candidates : detection.candidates)
        .slice(0, 3).map(c => c.part);
      assert.deepEqual(await el("target-candidate").evaluateAll(nodes => nodes.map(n => n.dataset.part)), ranked);
      await expect(ballot.locator(".review-option:is(.selected, [aria-pressed=true], [aria-selected=true])")).toHaveCount(0);
      await expect(el("target-none")).toBeVisible();
      single.push(id);
      await ballot.locator('[data-testid="target-candidate"][data-part="' + parts.get(id) + '"]').click();
    }
    assert.deepEqual([...single].sort(), expectedSingle);
    await expect(el("confirm-part-sheet")).toHaveCount(0);
    await expect(el("target-result")).toContainText("能拼！");

    let finder;
    if (present) {
      // Open an actual build after individual shape confirmation. Save this working assignment,
      // then replay a legacy snapshot with that same physical link but without a settled shape.
      await el("target-action").click();
      await el("start-build").click();
      await el("step-part").first().click();
      const focused = page.locator(".kit-find-stage[data-detection]");
      await expect(focused).toHaveAttribute("data-detection", /:d110$/);
      const state = await snapshot();
      const physical = state.plan.detFor[0][0];
      assert.equal(rawId(physical), "d110");
      assert.equal(state.edits[physical].confirmed, true);
      assert.equal(state.edits[physical].part, "3039");
      for (const edit of [{ colour: 1 }, { part: "3001", colour: 1, confirmed: true }]) {
        await page.goto(site.url + "/samples/01.jpg");
        await page.evaluate(({key, state, physical, edit}) => {
          state.edits[physical] = edit;
          // An older/inconsistent producer may say this high-confidence shape was already certain.
          state.recognition.detections.find(d => d.id === physical).uncertain = false;
          localStorage.setItem(key, JSON.stringify(state));
        }, {key, state, physical, edit});
        await page.goto(site.url + "/#build");
        await el("step-part").first().click();
        await expect(el("find-shortage")).toBeVisible();
        await expect(focused).toHaveCount(0);
        const restored = await snapshot();
        assert.deepEqual(restored.edits[physical], edit);
        assert.equal(restored.plan.detFor[0][0], null);
        assert.equal(restored.plan.match.missingCount, 1);
      }
      finder = { afterIndividualConfirmation: "d110", staleRiskOnlyColourEdit: null,
        staleRiskConfirmedAs3001: null, staleMissingCount: 1 };
    }
    assert.deepEqual(errors, []);
    assert.equal(posts, 1);
    return {case: kind, totalDetections: 333, quality, grouped, single, finder, interceptedRecognitions: posts};
  } finally {
    await page.close();
  }
}

try {
  const cases = [];
  await mkdir(output, {recursive: true});
  for (const kind of ["missing", "present", "null", "unknown", "invalid-reasons"]) {
    cases.push(await run(kind));
    console.log(engine, kind, cases.at(-1).grouped, cases.at(-1).single);
  }
  const fixture = {
    input: ".tmp/xhs/pile.json", source: "original local recording plus in-memory optional-field variants",
    sha256: createHash("sha256").update(raw).digest("hex"),
  };
  await writeFile(path.join(output, engine + ".json"), JSON.stringify({engine, fixture, cases}, null, 2) + "\n");
} finally {
  await browser.close();
  site.close();
}
