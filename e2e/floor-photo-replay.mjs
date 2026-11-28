// VITE_API=/replay npx vite build --config web/vite.config.ts --outDir /tmp/savebrick-pile
// node e2e/floor-photo-replay.mjs /tmp/savebrick-pile [--baseline] [--webkit]
// Local files stay local. Only counts, physical IDs, dimensions and hashes go into evidence.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { webkit } from "playwright";
import { launchBrowser, serveBuild, uiEvidenceDir } from "./ui-browser.mjs";

const [directory, ...options] = process.argv.slice(2);
assert(directory, "Pass a production build made with VITE_API=/replay");
const baseline = options.includes("--baseline");
const engine = options.includes("--webkit") ? "webkit" : "chromium";
const output = path.join(uiEvidenceDir, "photo-quality");
const photo = path.resolve(".tmp/xhs/pile.jpg");
const responseBytes = await readFile(".tmp/xhs/pile.json");
const recording = JSON.parse(responseBytes);
const byId = new Map(recording.detections.map((d) => [d.id, d]));
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const digest = hash(await readFile(photo));
const reference = JSON.parse(
  execFileSync(
    process.env.PYTHON || ".venv/bin/python",
    ["e2e/pile-floor-reference.py", photo, ".tmp/xhs/pile.json"],
    { encoding: "utf8" },
  ),
);
const exampleIds = ["d117", "d155", "d233"];
const tanIds = recording.detections.filter((d) => d.colour === 19).map((d) => d.id);
const coveredFloor = new Set([...reference.pixelMajority, ...reference.visualMajority, ...exampleIds]);
const rawId = (id) => id.split(":").at(-1);
const firstChoice = (d) => d.candidates.slice(0, 3).find((c) => c.part !== "other" && c.score > 0)?.part;
const eligible = new Set(
  recording.detections
    .filter((d) => d.uncertain && d.candidates[0]?.part !== "other" && d.candidates[0]?.score >= 0.05)
    .map((d) => d.id),
);
const model = (id, parts) => ({
  id,
  name: id,
  category: "toy",
  difficulty: 1,
  image: "thumb/apple-tree.webp",
  steps: 1,
  pieces: parts.length,
  placements: [
    parts.map((part, i) => ({
      part,
      colour: "any",
      x: (i % 22) * 8,
      z: Math.floor(i / 22) * 8,
      layer: 0,
      rot: 0,
    })),
  ],
});
// A test-only bill of materials requests a slot for each available ranked physical guess.
// This makes sure a particular library model's selection cannot hide a risky detection.
const review = model(
  "all-recorded-proposals",
  recording.detections
    .map((d) => (d.uncertain ? firstChoice(d) : d.part))
    .filter((part) => part && part !== "other"),
);
const finder = model("one-recorded-plate", ["3022"]);
const browser = engine === "webkit" ? await webkit.launch() : await launchBrowser();
const site = await serveBuild(directory);
const page = await browser.newPage({
  viewport: { width: 375, height: 667 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
  locale: "zh-CN",
  reducedMotion: "reduce",
});
const el = (id) => page.getByTestId(id);
const errors = [];
const posts = [];
page.on("pageerror", (err) => errors.push(err.message));
page.setDefaultTimeout(12000);
await page.route("**/*", async (route) => {
  const url = new URL(route.request().url());
  if (url.origin !== site.url) {
    errors.push("Unexpected origin " + url.origin);
    return route.abort();
  }
  if (url.pathname === "/replay/recognize") {
    assert.equal(route.request().method(), "POST");
    posts.push(url.pathname);
    return route.fulfill({ json: recording });
  }
  if (url.pathname === "/library/index.json") return route.fulfill({ json: { models: [review, finder] } });
  if (url.pathname === "/library/adaptive.json") return route.fulfill({ json: { families: [] } });
  return route.continue();
});
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("pinsha-state-v1")));
async function runBallots() {
  await page.goto(site.url + "/samples/01.jpg");
  await page.evaluate(
    (target) => {
      localStorage.setItem(
        "pinsha-state-v1",
        JSON.stringify({ screen: "photo-guide", target, consented: true }),
      );
    },
    { category: "toy", planId: review.id },
  );
  await page.goto(site.url + "/#photo-guide");
  const chooser = page.waitForEvent("filechooser");
  await el("pick-photo").click();
  await (await chooser).setFiles(photo);
  await el("target-result").waitFor();
  const selected = await saved();
  assert.equal(selected.recognition.detections.length, 333);
  const quality = await el("photo-quality").allTextContents();
  if (!baseline) {
    assert.equal(quality.length, 1);
    assert(await el("quality-retake").isVisible());
  }
  await el("target-action").click();
  const batched = new Set(),
    single = new Set(),
    sizes = [];
  let batchPages = 0,
    singlePages = 0;
  for (let i = 0; i <= recording.detections.length; i++) {
    await page.waitForFunction(
      () =>
        !document.querySelector('[data-testid="confirm-part-sheet"]') ||
        document.querySelector('[data-testid="single-review"],[data-testid="review-piece"]'),
    );
    if ((await el("confirm-part-sheet").count()) === 0) break;
    const candidates = await el("review-piece").evaluateAll((nodes) =>
      nodes.map((node) => {
        const svg = node.querySelector("svg.photo");
        const box = svg.getBoundingClientRect(),
          vb = svg.viewBox.baseVal;
        return {
          id: node.dataset.detection,
          part: node.dataset.part,
          colour: Number(node.dataset.colour),
          width: box.width,
          height: box.height,
          viewWidth: vb.width,
          viewHeight: vb.height,
        };
      }),
    );
    if (candidates.length) {
      batchPages++;
      for (const row of candidates) {
        const id = rawId(row.id),
          det = byId.get(id);
        assert(!batched.has(id) && !single.has(id));
        assert(eligible.has(id));
        assert.equal(det.candidates[0].part, row.part);
        assert.equal(det.colour, row.colour);
        batched.add(id);
        sizes.push([row.width, row.height]);
        if (!baseline) {
          assert(!coveredFloor.has(id), "Floor candidate shown in batch: " + id);
          assert(row.width >= 96 && row.height >= 96, JSON.stringify(row));
          assert(
            row.viewWidth > det.bbox[2] && row.viewHeight > det.bbox[3],
            "Insufficient context around " + id,
          );
        }
      }
      await el("confirm-batch").click();
    } else {
      const id = rawId(await el("single-review").getAttribute("data-detection"));
      assert(!batched.has(id) && !single.has(id), "Repeated ballot " + id);
      single.add(id);
      singlePages++;
      await el("target-none").click();
    }
  }
  assert.equal(await el("confirm-part-sheet").count(), 0);
  const expected = recording.detections.filter((d) => d.uncertain && firstChoice(d)).map((d) => d.id);
  assert.deepEqual(new Set([...batched, ...single]), new Set(expected));
  assert(batchPages > 0 && singlePages > 0);
  const overlap = (ids) => ids.filter((id) => batched.has(id));
  if (baseline) assert(overlap(exampleIds).length > 0, "Did not reproduce the original warning");
  else {
    assert(
      exampleIds.every((id) => single.has(id)),
      "All reported examples must get an individual ballot",
    );
    assert.deepEqual(overlap(tanIds), [], "A wood-coloured guess entered the group");
  }
  return {
    quality: quality.join(" "),
    input: byId.size,
    uncertain: recording.detections.filter((d) => d.uncertain).length,
    withUsableTopThree: expected.length,
    eligibleByOriginalGate: eligible.size,
    batchPages,
    singlePages,
    totalBatched: batched.size,
    totalIndividual: single.size,
    minimumPhotoCssPx: [Math.min(...sizes.map((v) => v[0])), Math.min(...sizes.map((v) => v[1]))],
    floor: {
      pixelProxy: { majority: reference.pixelMajority.length, batched: overlap(reference.pixelMajority) },
      independentVisual: {
        majority: reference.visualMajority.length,
        batched: overlap(reference.visualMajority),
      },
      reportedExamples: overlap(exampleIds),
    },
    tan: { total: tanIds.length, batched: overlap(tanIds) },
    batchIds: [...batched],
    examplesIndividually: exampleIds.filter((id) => single.has(id)),
  };
}
async function rejectFinder() {
  // Re-open a pre-existing build where d233 had already been accepted. d249 was also
  // accepted as the same mould and colour. No other uncertain guesses count as stock.
  await page.goto(site.url + "/samples/01.jpg");
  await page.evaluate((finder) => {
    const state = JSON.parse(localStorage.getItem("pinsha-state-v1"));
    const { detections } = state.recognition;
    const first = detections.find((d) => d.id.endsWith(":d233"));
    const spare = detections.find((d) => d.id.endsWith(":d249"));
    for (const d of [first, spare])
      if (d.part !== "3022" || d.colour !== 19) throw Error("Unexpected recording");
    state.edits = Object.fromEntries(
      [first, spare].map((d) => [d.id, { part: d.part, colour: d.colour, confirmed: true }]),
    );
    state.target = { category: "toy", planId: finder.id };
    state.screen = "build";
    const model = { ...finder, steps: finder.placements };
    const selected = {
      model,
      key: "f:" + model.id,
      name: model.name,
      match: {
        modelId: model.id,
        assignment: [[19]],
        assigned: [[true]],
        buildable: true,
        missing: [],
        missingCount: 0,
        nearlyBuildable: false,
        adaptive: false,
        inventoryShare: 1,
        exactColourShare: 1,
        score: 1,
        pieces: 1,
      },
    };
    state.selected = selected;
    state.plan = { ...selected, step: 0, detFor: [[first.id]] };
    localStorage.setItem("pinsha-state-v1", JSON.stringify(state));
  }, finder);
  await page.goto(site.url + "/#build");
  await el("step-part").click();
  const active = page.locator(".kit-find-stage[data-detection]");
  const id = rawId(await active.getAttribute("data-detection"));
  assert.equal(id, "d233");
  await el("find-reject").click();
  const spare = rawId(await active.getAttribute("data-detection"));
  assert.equal(spare, "d249");
  let state = await saved();
  const full = (id) => state.recognition.detections.find((d) => rawId(d.id) === id).id;
  assert(state.edits[full(id)].deleted && state.edits[full(id)].noCandidate);
  assert.deepEqual(state.plan.detFor, [[full(spare)]]);
  await page.reload();
  await el("step-part").click();
  assert.equal(rawId(await active.getAttribute("data-detection")), spare);
  await el("find-reject").click();
  await el("find-shortage").waitFor();
  assert.equal(await el("find-zoom").count(), 0);
  state = await saved();
  assert.deepEqual(state.plan.detFor, [[null]]);
  assert(!state.plan.match.buildable && state.plan.match.missingCount === 1);
  for (const key of [id, spare]) assert(state.edits[full(key)].noCandidate && state.edits[full(key)].deleted);
  await page.goto(site.url + "/samples/01.jpg");
  await page.goto(site.url + "/#inventory");
  const ready = el("inventory-tab-ready");
  await ready.waitFor();
  await ready.click();
  assert.equal(await page.getByRole("button", { name: "修改米色2×2 薄板", exact: true }).count(), 0);
  const tabCounts = {};
  for (const tab of ["ready", "missing", "unknown"]) {
    const button = el("inventory-tab-" + tab);
    await button.click();
    tabCounts[tab] = await button.innerText();
    const more = page.getByRole("button", { name: /再看/ });
    while (await more.count()) await more.click();
    for (const key of [id, spare])
      assert.equal(
        await page.locator('[data-testid="inventory-detection"][data-detection="' + full(key) + '"]').count(),
        0,
      );
  }
  const usable = recording.detections.filter((d) => !d.uncertain && d.part !== "other").length;
  assert.match(tabCounts.ready, new RegExp(String.raw`\b${usable}\b`));
  return {
    rejected: id,
    replacement: spare,
    afterReload: spare,
    afterSecondRejectionMissingCount: 1,
    rejectedAbsentFromEveryTab: true,
    inventoryTabs: tabCounts,
  };
}
try {
  const ballots = await runBallots();
  const find = baseline ? null : await rejectFinder();
  assert.deepEqual(errors, []);
  assert.equal(posts.length, 1);
  await mkdir(output, { recursive: true });
  const result = {
    engine,
    phase: baseline ? "before" : "after",
    photoSha256: digest,
    responseSha256: hash(responseBytes),
    interceptedLocalPosts: posts.length,
    ballots,
    find,
  };
  await writeFile(
    path.join(output, `pile-${result.phase}-${engine}.json`),
    JSON.stringify(result, null, 2) + "\n",
  );
  console.log(result.phase, engine, ballots.totalBatched, ballots.totalIndividual, ballots.floor, find);
} finally {
  await browser.close();
  site.close();
}
