// The 16 user-reviewed shapes alone drive this physical-ID regression (no accuracy metric).
// With the isolated UI at 5375 and VITE_API=http://127.0.0.1:5375/replay:
// node e2e/physical-review-memory.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { launchBrowser } from "./ui-browser.mjs";
import { backToHome, cases, library, pickTarget, raw, rawById, rawId, saved, startTargetReplay } from "./target-review-replay.mjs";

const user = JSON.parse(await readFile(new URL("./fixtures/IMG_7620-shape-review.json", import.meta.url), "utf8")).detections;
const origin = process.env.REVIEW_URL ?? "http://127.0.0.1:5375";
const browser = await launchBrowser();

async function verify(page) {
  const el = name => page.getByTestId(name);
  const seen = new Set();
  const accepted = new Map();
  const declined = new Set();

  async function resolveSingle() {
    const single = el("single-review");
    const id = rawId(await single.getAttribute("data-detection"));
    assert(!seen.has(id), id + " reappeared after a decision");
    // This targeted state regression uses only the 16 visual reviews. It does not score accuracy.
    const truth = user[id];
    const candidates = single.getByTestId("target-candidate");
    const offered = await candidates.evaluateAll(nodes => nodes.map(node => node.dataset.part));
    const expected = rawById.get(id).candidates.slice(0, 3).map(c => c.part);
    assert.deepEqual(offered, [...new Set(expected)].filter(part => part !== "other"));
    if (truth?.status === "piece" && offered.includes(truth.part)) {
      await single.locator('[data-testid="target-candidate"][data-part="' + truth.part + '"]').click();
      accepted.set(id, truth.part);
    } else {
      await el("target-none").click();
      declined.add(id);
    }
    seen.add(id);
  }

  async function reviewCurrent() {
    let presentations = 0;
    while ((await el("target-action").innerText()) === "先确认") {
      await el("target-action").click();
      const sheet = el("confirm-part-sheet");
      await sheet.waitFor();
      await sheet.locator('[data-testid="review-piece"],[data-testid="single-review"]').first().waitFor();
      while (await sheet.count()) {
        if (await sheet.evaluate(node => !!node.closest("[data-closing]")).catch(() => true)) {
          await sheet.waitFor({state:"detached"}); break;
        }
        assert(++presentations <= raw.detections.length, "Review did not terminate");
        if (!await el("single-review").count()) {
          // Open one actual photo instead of approving the batch on the drawing's assumption.
          const rows = el("review-piece");
          const ids = await rows.evaluateAll(nodes => nodes.map(n => n.dataset.detection.split(":").at(-1)));
          for (const id of ids) assert(!seen.has(id), id + " entered another batch after a decision");
          await rows.first().click();
        }
        await resolveSingle();
      }
    }
    return presentations;
  }

  async function assertRemembered(original) {
    const s = await saved(page);
    assert.deepEqual(s.recognition, original, "Changing drawings or reloading replaced the exposure");
    const key = id => original.detections.find(d => rawId(d.id) === id).id;
    assert.equal(s.edits[key("d17")].part, "3001");
    assert.equal(s.edits[key("d17")].confirmed, true);
    assert.equal(s.edits[key("d69")].noCandidate, true);
    assert.equal(s.edits[key("d69")].part, undefined);
    const chosen = Object.entries(s.edits).filter(([, e]) => e.confirmed && e.part !== undefined);
    assert.deepEqual(new Map(chosen.map(([id, e]) => [rawId(id), e.part])), accepted);
    assert.deepEqual(new Set(Object.keys(s.edits).filter(id => s.edits[id].noCandidate).map(rawId)), declined);
    assert.equal(s.added.length, 0);
    return accepted.size;
  }

  const original = (await saved(page)).recognition;
  assert.deepEqual(original.detections.map(({ id, photoId, ...d }) => ({ id: rawId(id), ...d })), raw.detections);
  // Both drawings have a reason to suggest different moulds from these same raw ballots.
  const requirements = id => new Set(library.find(m => m.id === id).partsList.map(line => line.part));
  const frameParts = requirements("base-a-frame"), benchParts = requirements("mini-bench-four");
  for (const [id, onFrame, onBench] of [["d17", "3032", "3020"], ["d69", "3009", "3010"]]) {
    const ballot = rawById.get(id).candidates.slice(0, 3).map(c => c.part);
    assert(frameParts.has(onFrame) && benchParts.has(onBench));
    assert(ballot.includes(onFrame) && ballot.includes(onBench));
  }
  const frame = await reviewCurrent();
  assert.equal(accepted.get("d17"), "3001");
  assert(declined.has("d69"), "The recorded 3666 should be explicitly declined when absent from the three candidates");
  await assertRemembered(original);

  const followups = [];
  for (const target of cases.filter(c => c.id !== "base-a-frame")) {
    const { id } = target;
    await backToHome(page);
    await pickTarget(page, target, false);
    await el("target-result").waitFor();
    await assertRemembered(original);
    await page.reload();
    await el("target-result").waitFor();
    assert.equal(await el("target-result").getAttribute("data-plan"), id);
    await assertRemembered(original);
    followups.push({ id, presentations: await reviewCurrent() });
    await assertRemembered(original);
  }
  await page.getByRole("button", { name: "我的零件", exact: true }).click();
  const count = await assertRemembered(original);
  assert.equal(Number(await el("inventory-tab-ready").locator("b").innerText()), count);
  const yellowBrick = el("inventory-item").filter({ has: page.getByRole("button", { name: "修改黄色2×4 砖", exact: true }) });
  assert(Number(await yellowBrick.locator(".rv-count-controls b").innerText()) >= 1, "d17 must be visible in usable inventory");
  return { exposure: "IMG_7620", basis: "visual-fixture-only", first: { id: "base-a-frame", presentations: frame },
    followups, accepted: count, declined: declined.size, retained: { d17: "3001", d69: "都不是" } };
}

try {
  const target = cases.find(c => c.id === "base-a-frame");
  const { context, page, assertIsolated } = await startTargetReplay(browser, { origin, target });
  try {
    const result = await verify(page);
    assertIsolated();
    console.log(JSON.stringify(result));
  } finally {
    await context.close();
  }
} finally {
  await browser.close();
}
