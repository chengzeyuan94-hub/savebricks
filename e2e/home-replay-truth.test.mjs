import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadHomeTruth, mapHomeInstances } from "./home-replay-truth.mjs";

const classes = new Set(["3001", "3004"]);
const photo = "example.jpg";
const box = (id, bbox) => ({ id, bbox });
const recorded = (...detections) => ({ image: photo, size: [100, 100], detections });
const annotated = (...instances) => ({ image: photo, size: [100, 100], reviewed: true, instances });
const part = (id, bbox, colour = 212) => ({ ...box(id, bbox), part: "3004", colour });

test("uses the geometry and human mould/extended colour, independent of model scores and matching IDs", () => {
  const detections = recorded({
    ...box("d1", [10, 10, 10, 10]),
    part: "3001",
    colour: 4,
    candidates: [{ part: "3001", score: 1 }],
  }, box("d2", [30, 30, 10, 10]));
  const labels = { ...annotated(part("d2", [20, 20, 20, 20]), part("d1", [60, 60, 20, 20], 0)), size: [200, 200] };
  const { byDetection, coverage } = mapHomeInstances(detections, labels, classes);
  assert.deepEqual(byDetection.get("d1"), {
    status: "piece",
    part: "3004",
    colour: 212,
    reason: "human-label",
    labelIds: ["d2"],
    iou: 1,
  });
  assert.equal(byDetection.get("d2").colour, 0);
  assert.equal(coverage.matchedOneToOne, 2);
});

test("keeps other, explicit false positives, ambiguous judgements and unobserved instances separate", () => {
  const detections = recorded(...Array.from({ length: 5 }, (_, i) => box("d" + i, [i * 16, 0, 8, 8])));
  const labels = annotated(
    { ...box("a", [0, 0, 8, 8]), part: "other" },
    { ...box("b", [16, 0, 8, 8]), part: "not-a-brick" },
    { ...part("c", [32, 0, 8, 8]), unsure: true },
    { ...part("d", [48, 0, 8, 8]), colour: null },
    part("missed", [80, 80, 8, 8]),
  );
  const partial = mapHomeInstances(detections, labels, classes);
  assert.deepEqual([...Array(5).keys()].map((i) => partial.byDetection.get("d" + i).status), [
    "other",
    "false-positive",
    "ambiguous",
    "ambiguous",
    "unreviewed",
  ]);
  assert.deepEqual(partial.coverage.unmatchedLabelIds, ["missed"]);
  const full = mapHomeInstances(detections, { ...labels, complete: true }, classes);
  assert.equal(full.byDetection.get("d4").status, "false-positive");
});

test("a detection enclosing two annotated bricks is excluded; duplicate fragments cannot count the same brick twice", () => {
  const detections = recorded(
    box("union", [0, 0, 20, 10]),
    box("exact", [0, 0, 10, 10]),
    box("duplicate", [10, 0, 10, 10]),
    box("exact-b", [10, 0, 10, 10]),
  );
  const labels = annotated(part("first", [0, 0, 10, 10]), part("second", [10, 0, 10, 10]));
  const mapped = mapHomeInstances(detections, labels, classes);
  assert.deepEqual(mapped.byDetection.get("union").labelIds, ["first", "second"]);
  assert.equal(mapped.byDetection.get("union").status, "ambiguous");
  assert.equal(mapped.byDetection.get("exact").status, "piece");
  assert.equal(mapped.byDetection.get("exact-b").status, "piece");
  assert.equal(mapped.byDetection.get("duplicate").status, "ambiguous");
  assert.equal(mapped.coverage.byStatus.piece, 2);
  assert.equal(mapped.coverage.humanByStatus.piece, 2);
  assert.equal(mapped.coverage.geometryReasons["competing-geometry"], 1);
});

test("uses mask overlap for two polygons and the official half-IoU cutoff for boxes", () => {
  const a = [[0, 0], [10, 0], [0, 10]], b = [[10, 10], [10, 0], [0, 10]];
  const raw = recorded(
    { id: "opposite-triangle", polygon: a },
    box("half", [20, 20, 10, 10]),
    box("low", [40, 20, 10, 10]),
  );
  const labels = annotated(
    { id: "diagonal", part: "3004", colour: 212, polygon: b },
    part("half", [20, 20, 5, 10]),
    part("low", [40, 20, 4, 10]),
  );
  const { byDetection } = mapHomeInstances(raw, labels, classes);
  assert.equal(byDetection.get("opposite-triangle").status, "ambiguous");
  assert.equal(byDetection.get("half").iou, .5);
  assert.equal(byDetection.get("low").status, "ambiguous");
});

test("only calls an instance merged if the human annotation explicitly says so; draft files cannot certify it", () => {
  const raw = recorded(box("d1", [0, 0, 20, 10]));
  const labels = annotated({ ...box("a", [0, 0, 20, 10]), status: "merged" });
  const mapped = mapHomeInstances(raw, labels, classes);
  assert.equal(mapped.byDetection.get("d1").status, "merged");
  assert.equal(mapped.byDetection.get("d1").reason, "human-label");
  assert.throws(() => mapHomeInstances(raw, { ...labels, status: "draft" }, classes), /draft|final/i);
  assert.throws(
    () => mapHomeInstances(raw, { ...labels, reviewed: undefined }, classes),
    /final or individually reviewed/,
  );
});

test("a clean confirmed delivery can omit optional review flags without accepting drafts or model proposals", () => {
  const raw = recorded(box("d1", [0, 0, 10, 10]));
  const clean = { image: photo, size: raw.size, instances: [part("l", [0, 0, 10, 10])] };
  assert.equal(
    mapHomeInstances(raw, clean, classes, { formalDelivery: true }).byDetection.get("d1").status,
    "piece",
  );
  assert.throws(
    () => mapHomeInstances(raw, { ...clean, status: "draft" }, classes, { formalDelivery: true }),
    /draft|final/i,
  );
  const proposed = { ...clean, instances: [{ ...clean.instances[0], confidence: .99 }] };
  assert.equal(
    mapHomeInstances(raw, proposed, classes, { formalDelivery: true }).byDetection.get("d1").status,
    "unreviewed",
  );
});

test("proposal fields survive only explicitly human-reviewed rows", () => {
  const raw = recorded(box("a", [0, 0, 8, 8]), box("b", [20, 0, 8, 8]));
  const source = annotated({ ...part("proposed", [0, 0, 8, 8]), confidence: .99 }, {
    ...part("checked", [20, 0, 8, 8]),
    confidence: .12,
    reviewed: true,
    occluded: true,
    shadow: true,
  });
  const mapped = mapHomeInstances(raw, source, classes);
  assert.equal(mapped.byDetection.get("a").status, "unreviewed");
  assert.equal(mapped.byDetection.get("b").status, "piece");
  assert.throws(
    () => mapHomeInstances(raw, { ...source, source: "prediction" }, classes),
    /Prediction provenance/,
  );
});

test("only reads an image-identified instance document from the official directory and records its source", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "savebrick-home-truth-"));
  try {
    const dir = path.join(root, "data/real-home/labels");
    const raw = recorded(box("d1", [0, 0, 20, 10]));
    assert.equal((await loadHomeTruth(raw, { root })).reason, "official-label-directory-absent");
    await mkdir(dir, { recursive: true });
    await mkdir(path.join(root, "catalog"), { recursive: true });
    await writeFile(path.join(root, "catalog/classes-23.json"), JSON.stringify({ classes: [...classes] }));
    const file = path.join(dir, "example.json");
    await writeFile(
      file,
      JSON.stringify({ ...annotated(part("a", [0, 0, 20, 10])), image: "somewhere-else.jpg" }),
    );
    await assert.rejects(loadHomeTruth(raw, { root }), /identity/);
    await writeFile(file, JSON.stringify(raw));
    await assert.rejects(loadHomeTruth(raw, { root }), /human instance/);
    await writeFile(file, JSON.stringify(annotated(part("a", [0, 0, 20, 10]))));
    const mapped = await loadHomeTruth(raw, { root });
    assert.equal(mapped.available, true);
    assert.equal(mapped.source.file, "data/real-home/labels/example.json");
    assert.match(mapped.source.sha256, /^[a-f0-9]{64}$/);
    assert.equal(mapped.byDetection.get("d1").part, "3004");
    await writeFile(file, JSON.stringify({ ...annotated(part("a", [0, 0, 20, 10])), size: [100, 50] }));
    await assert.rejects(loadHomeTruth(raw, { root }), /aspect ratios/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
