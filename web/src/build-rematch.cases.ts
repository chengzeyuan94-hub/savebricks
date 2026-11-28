import { describe, expect, it } from "vitest";
import { refreshRejectedPlan, rejectFoundBrick } from "./build-rematch";
import { matchInventory } from "./recommend";
import { assignDetections, effectiveDetections, getState, inventory, unreviewedDetections, type AppState } from "./state";
import type { Detection, Model, Placement } from "./types";

const plate = (colour = 19): Placement => ({ part: "3023", colour, layer: 0, x: 0, z: 0, rot: 0 });
function detection(id: string, confidence: number, colour = 19, uncertain = false): Detection {
  return { id, confidence, part: "3023", colour, uncertain, bbox: [10, 10, 6, 6], polygon: [],
    candidates: [], colour_candidates: [] };
}
function building(steps: Placement[][], detections: Detection[], options: Partial<AppState> = {}): AppState {
  const model: Model = { id: "test", name: "测试图纸", steps };
  const state = { ...getState(), ...options, screen: "build" as const,
    recognition: { image: { width: 100, height: 100 }, crowded: false, detections } };
  const match = matchInventory(model, inventory(state));
  const plan = { key: "f:test", model, match, step: 0, detFor: assignDetections(state, model, match) };
  return { ...state, selected: plan, plan };
}

describe("rejecting the physical detection shown in the finder", () => {
  it("requires a shape decision for a risk-marked detection, including assignments saved by an older client", () => {
    const brick = detection("risky", 1);
    const previous = building([[plate()]], [brick, detection("safe", .8)]);
    expect(previous.plan!.detFor).toEqual([["risky"]]);
    const recognition = { ...previous.recognition!, detections: [{ ...brick, background_risk: true }, detection("safe", .8)] };
    const flagged = { ...previous, recognition, edits: { risky: { colour: 19 } } };
    expect(unreviewedDetections(flagged).map(d => d.det.id)).toEqual(["risky"]);
    expect(inventory(flagged)).toEqual([{ part: "3023", colour: 19, count: 1 }]);
    expect(assignDetections(flagged, previous.plan!.model, previous.plan!.match)).toEqual([["safe"]]);
    expect(refreshRejectedPlan(flagged, previous.plan!).detFor).toEqual([["safe"]]);
    const accepted = { ...flagged, edits: { risky: { confirmed: true, part: "3023" } } };
    expect(inventory(accepted)).toEqual([{ part: "3023", colour: 19, count: 2 }]);
    expect(refreshRejectedPlan(accepted, previous.plan!)).toBe(previous.plan);
    expect(assignDetections(accepted, previous.plan!.model, previous.plan!.match)).toEqual([["risky"]]);
    // Legacy edits can retain a prior "none of these" flag after the user chose a named mould.
    expect(refreshRejectedPlan({ ...flagged, edits: { risky: { noCandidate: true, part: "3023" } } }, previous.plan!))
      .toBe(previous.plan);
    const corrected = { ...flagged, edits: { risky: { part: "3001", confirmed: true } } };
    expect(refreshRejectedPlan(corrected, previous.plan!).detFor).toEqual([["safe"]]);
    const recoloured = { ...flagged, edits: { risky: { part: "3023", colour: 4, confirmed: true } } };
    expect(refreshRejectedPlan(recoloured, previous.plan!).detFor).toEqual([["safe"]]);
  });
  it("removes a formerly confirmed correction from all bins and moves on to the next usable piece", () => {
    const floor = { ...detection("photo:floor", .99, 71, true), part: "other" };
    const state = building([[plate()]], [floor, detection("photo:spare", .8), detection("photo:guess", .9, 19, true)], {
      edits: { [floor.id]: { part: "3023", colour: 19, confirmed: true } },
    });
    expect(state.plan!.detFor).toEqual([[floor.id]]);
    const patch = rejectFoundBrick(state, floor.id)!;
    expect(patch.edits[floor.id]).toEqual({ noCandidate: true, deleted: true });
    expect(patch.plan!.detFor).toEqual([["photo:spare"]]);
    expect(patch.plan!.match.buildable).toBe(true);
    expect(patch.selected).toBe(patch.plan);
    const restored: AppState = JSON.parse(JSON.stringify({ ...state, ...patch }));
    expect(effectiveDetections(restored).filter(d => !d.deleted).map(d => d.det.id)).toEqual(["photo:spare", "photo:guess"]);
    expect(inventory(restored)).toEqual([{ part:"3023", colour:19, count:1 }]);
    expect(unreviewedDetections(restored).map(d => d.det.id)).toEqual(["photo:guess"]);
    expect(refreshRejectedPlan(restored, state.plan!).detFor).toEqual([["photo:spare"]]);
    expect(rejectFoundBrick(restored, floor.id)).toBeUndefined();

    const last = rejectFoundBrick(restored, "photo:spare")!;
    expect(last.plan!.detFor).toEqual([[null]]);
    expect(last.plan!.match).toMatchObject({ buildable: false, missingCount: 1, missing: [{part:"3023",colour:19,count:1}] });
    expect(inventory({ ...restored, ...last })).toEqual([]);
  });

  it("keeps prior physical and hand-added placements, and can replace the current piece from another photo and colour", () => {
    const steps = [[plate(14), plate()], [plate()], [plate()]];
    const floor = detection("floor", .99), first = detection("first", 1), future = detection("future", .8);
    const alternative = { ...detection("second:blue", .7, 1), photoId:"second" };
    const state = building(steps, [floor, first, future, alternative], { added: [{part:"3023",colour:14,count:1}] });
    state.plan!.step = 1;
    expect(state.plan!.detFor).toEqual([[null,"first"],["floor"],["future"]]);

    const next = rejectFoundBrick(state, "floor")!.plan!;
    expect(next.detFor[0]).toEqual([null, "first"]);
    expect(new Set(next.detFor.slice(1).flat())).toEqual(new Set(["future","second:blue"]));
    expect(next.match.assignment[0]).toEqual([14, 19]);
    expect(next.match.buildable).toBe(true);
    expect(next.match.missingCount).toBe(0);
    expect(next.match.exactColourShare).toBe(.75);
  });

  it("retains skipped shortages in full-plan counts after matching later steps", () => {
    const model = [[{...plate(),part:"3001"}],[plate()]];
    const state = building(model, [detection("floor", 1)]);
    state.plan!.step = 1;
    const next = rejectFoundBrick(state, "floor")!.plan!;
    expect(next.match.pieces).toBe(2);
    expect(next.match.missingCount).toBe(2);
    expect(next.match.assigned).toEqual([[false],[false]]);
    expect(next.match.missing).toEqual([{part:"3001",colour:19,count:1},{part:"3023",colour:19,count:1}]);
  });

  it("does not charge pieces from a replaced photo against stock after a retake", () => {
    const state = building([[plate()], [plate()], [plate()]], [detection("floor",1), detection("spare",.8)], {
      added: [{part:"3023",colour:19,count:1}],
    });
    state.plan = { ...state.plan!, step: 1, stockStartStep: 1, detFor: [[null], ["floor"], ["spare"]] };
    const next = rejectFoundBrick(state, "floor")!.plan!;
    expect(next.match.assigned).toEqual([[true],[true],[true]]);
    expect(next.detFor).toEqual([[null], ["spare"], [null]]);
    expect(next.stockStartStep).toBe(1);
  });
});
