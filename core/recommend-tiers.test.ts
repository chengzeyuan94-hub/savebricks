import { describe, expect, it } from "vitest";
import { fixtureCatalogue } from "./__fixtures__/catalogues";
import { matchLibrary } from "./matcher";
import { recommendTiers } from "./recommend-tiers";
import type { Model, Placement } from "./types";

const catalogue = fixtureCatalogue();
const redBricks = { part: "3003", colour: 4, count: 8 };
type Demand = [part: string, colour: number, count: number];

function model(id: string, ...demands: Demand[]): Model {
  const steps: Placement[][] = [];
  for (const [part, colour, count] of demands) {
    for (let i = 0; i < count; i++) {
      steps.push([{ part, colour, x: 0, z: 0, layer: steps.length * 3, rot: 0 }]);
    }
  }
  return { id, name: id, steps };
}

describe("recommendTiers", () => {
  it("starts with a buildable eight-piece model and keeps the actual missing quantities and colours", () => {
    const results = matchLibrary([redBricks], [
      model("ready-eight", ["3003", 4, 8]),
      model("missing-small", ["3001", 1, 2]),
      model("near", ["3003", 4, 8], ["3004", 14, 2], ["3001", 1, 1]),
      model("further", ["3003", 4, 8], ["3004", 14, 4]),
    ], catalogue);
    const { mode, smallReady, nearestLarger } = recommendTiers(results);
    expect(mode).toBe("small-ready");
    expect(smallReady.map(m => m.modelId)).toEqual(["ready-eight"]);
    expect(nearestLarger.map(m => m.modelId)).toEqual(["near"]);
    expect(nearestLarger[0].missingCount).toBe(3);
    expect(nearestLarger[0].missing).toEqual([
      { part: "3001", colour: 1, count: 1 },
      { part: "3004", colour: 14, count: 2 },
    ]);
  });

  it("shows a ready nine-piece model ahead of a larger model that needs one brick", () => {
    const results = matchLibrary([{ ...redBricks, count: 9 }], [
      model("eight", ["3003", 4, 8]), model("nine", ["3003", 4, 9]), model("ten", ["3003", 4, 10]),
    ], catalogue);
    const { mode, smallReady, nearestLarger } = recommendTiers(results);
    expect(mode).toBe("larger-ready");
    expect(smallReady.map(m => m.modelId)).toEqual(["eight"]);
    expect(nearestLarger.map(m => [m.modelId, m.missingCount, m.missing])).toEqual([["nine", 0, []]]);
  });

  it("keeps the real larger gap even when nothing is close or ready", () => {
    const results = matchLibrary([], [
      model("one", ["3003", 4, 1]), model("nine", ["3003", 4, 9]),
    ], catalogue);
    const { mode, smallReady, nearestLarger } = recommendTiers(results);
    expect(mode).toBe("find-pieces");
    expect(smallReady).toEqual([]);
    expect(nearestLarger[0].missingCount).toBe(9);
    expect(nearestLarger[0].missing).toEqual([{ ...redBricks, count: 9 }]);
  });

  it("preserves UI plans and orders ties independently of input order", () => {
    const models = [
      model("b", ["3003", 4, 8], ["3004", 1, 1]),
      model("ten", ["3003", 4, 8], ["3001", 4, 1], ["3004", 1, 1]),
      model("a", ["3003", 4, 8], ["3004", 1, 1]),
      model("four", ["3003", 4, 4]),
      model("eight", ["3003", 1, 8]),
    ];
    const byId = new Map(models.map(m => [m.id, m]));
    const results = matchLibrary([redBricks, { part: "3001", colour: 4, count: 1 }], models, catalogue);
    const plans = Object.freeze(results.map(match => ({
      key: "f:" + match.modelId, model: byId.get(match.modelId)!, name: match.modelId, match,
    })));
    const { mode, smallReady, nearestLarger } = recommendTiers(plans);
    expect(smallReady.map(p => p.key)).toEqual(["f:eight", "f:four"]);
    expect(nearestLarger.map(p => p.key)).toEqual(["f:ten", "f:a", "f:b"]);
    expect(nearestLarger[0]).toBe(plans.find(p => p.key === "f:ten"));
    expect(recommendTiers([...plans].reverse())).toEqual({ mode, smallReady, nearestLarger });
  });

  it("returns two empty groups for an empty library, and no larger group for a small-only library", () => {
    expect(recommendTiers([])).toEqual({ mode: "empty", smallReady: [], nearestLarger: [] });
    const results = matchLibrary([redBricks], [model("four", ["3003", 4, 4])], catalogue);
    expect(recommendTiers(results)).toEqual({ mode: "small-ready", smallReady: results, nearestLarger: [] });
  });

  it("accepts the missing list from a PRD5 summary without inventing per-placement assignments", () => {
    const prd5 = { missingCount: 2, missing: [{ part: "3024", colour: 70, count: 2 }] };
    const summary = { ...prd5, modelId: "giraffe-mvp", pieces: 19, buildable: !prd5.missingCount };
    const plan = { name: "花斑长颈鹿", match: summary };
    expect(recommendTiers([summary]).nearestLarger[0]).toBe(summary);
    expect(recommendTiers([plan]).nearestLarger[0].match.missing).toBe(prd5.missing);
  });
});
