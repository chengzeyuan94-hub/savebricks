import "./review-background.cases";

import { describe, expect, it } from "vitest";
import { canBatchReview, neededConfirmations, reviewCandidates } from "./uncertain";
import type { Detection } from "./types";
import { getState, inventory, unreviewedDetections, type AppState } from "./state";

function detected(id: string, part: string, guesses: [string, number][]) {
  const det: Detection = {
    id, part, colour: 0, uncertain: true, bbox: [0, 0, 1, 1], polygon: [],
    candidates: guesses.map(([shape, score]) => ({ part: shape, score })),
    colour_candidates: [], confidence: guesses[0][1],
  };
  return { det, part, colour: 0 };
}

describe("reviewing only this drawing's uncertain pieces", () => {
  const missing = [{ part: "plate", colour: 0, count: 2 }];
  it("prefers the strongest evidence for the required shape and limits the batch to the quantity needed", () => {
    const weak = detected("weak", "block", [["block", .95], ["plate", .02]]);
    const middle = detected("middle", "plate", [["plate", .55]]);
    const best = detected("best", "other", [["plate", .72]]);
    expect(neededConfirmations([weak, middle, best], missing, new Set()).map(p => p.detection.det.id).sort())
      .toEqual(["best", "middle"]);
  });
  it("cannot promote rejected 'other' detections from zero scores or from outside their three best guesses", () => {
    const remote = detected("remote", "other", [["a", .3], ["b", .2], ["c", .1], ["plate", .01]]);
    const noScore = detected("none", "other", [["plate", 0]]);
    expect(neededConfirmations([remote, noScore], missing, new Set())).toHaveLength(0);
  });
  it("keeps fourth guesses out of the target review even if the drawing will remain incomplete", () => {
    const fourth = detected("fourth", "block", [["block", .6], ["a", .3], ["b", .2], ["plate", .1]]);
    const third = detected("third", "other", [["a", .8], ["b", .5], ["plate", .06]]);
    const one = [{ ...missing[0], count: 1 }];
    expect(neededConfirmations([fourth, third], one, new Set()).map(p => p.detection.det.id)).toEqual(["third"]);
    expect(neededConfirmations([fourth, third], missing, new Set())).toHaveLength(1);
  });
  it("allows only the raw first shape at the review cutoff to be confirmed in a batch", () => {
    const detection = detected("id", "other", [["a", .05], ["b", .035], ["c", .01]]);
    const first = { detection, choice: { part: "a", colour: 0 } };
    expect(canBatchReview(first)).toBe(true);
    expect(canBatchReview({ detection, choice: { part: "a", colour: 1 } })).toBe(false);
    expect(canBatchReview({ detection, choice: { part: "b", colour: 0 } })).toBe(false);
    detection.det.candidates[0].score = .04999;
    expect(canBatchReview(first)).toBe(false);
    expect(reviewCandidates(detection).map(c => c.part)).toEqual(["a", "b", "c"]);
    detection.det.candidates = [];
    detection.det.part = "a";
    expect(reviewCandidates(detection).map(c => c.part)).toEqual(["a"]);
    expect(canBatchReview(first)).toBe(false);
  });

  it("keeps the recogniser order even when the target asks for the third shape", () => {
    const d = detected("id", "c", [["a", .88], ["b", .09], ["c", .03], ["d", .001]]);
    const pending = neededConfirmations([d], [{ part: "c", colour: 0, count: 1 }], new Set());
    expect(pending).toHaveLength(1);
    expect(canBatchReview(pending[0])).toBe(false);
    expect(reviewCandidates(d).map(c => c.part)).toEqual(["a", "b", "c"]);
  });

  it("shows the recogniser's reserved shape guesses only on an individual background-risk ballot", () => {
    const d = detected("shadow", "other", [["block", .6], ["plate", .3], ["tile", .1], ["rail", .01]]);
    d.det.manual_candidates = d.det.candidates;
    d.det.candidates = [];
    d.det.background_risk = true;
    const pending = neededConfirmations([d], missing, new Set());
    expect(pending).toHaveLength(1);
    expect(reviewCandidates(d).map(c => c.part)).toEqual(["block", "plate", "tile"]);
    expect(canBatchReview({ detection: d, choice: { part: "block", colour: 0 } })).toBe(false);
    d.det.background_risk = false;
    expect(reviewCandidates(d)).toEqual([]);
  });

  it("does not treat a zero-probability critical colour as a match", () => {
    const single = detected("single", "plate", [["plate", .8]]);
    single.det.colour_candidates = [{ colour: 14, score: 0 }];
    expect(neededConfirmations([single], [{ part: "plate", colour: 14, count: 1 }], new Set(["plate|14"]))).toHaveLength(0);
  });
});


it("reuses one physical decision across targets and keeps a rejected ballot out of stock", () => {
  const one = detected("photo:d1", "a", [["a", .51], ["b", .09]]).det;
  const two = { ...one, id: "photo:d2" };
  const saved: AppState = {
    ...getState(), recognition: { image: { width: 10, height: 10 }, detections: [one, two], crowded: false },
    edits: { [one.id]: { part: "b", colour: 0, confirmed: true }, [two.id]: { noCandidate: true } },
  };
  const reused: AppState = { ...JSON.parse(JSON.stringify(saved)), target: { category: "base", planId: "another" } };
  expect(unreviewedDetections(reused)).toEqual([]);
  expect(inventory(reused)).toEqual([{ part: "b", colour: 0, count: 1 }]);
  const corrected = { ...reused, edits: { ...reused.edits, [two.id]: { ...reused.edits[two.id], part: "b", confirmed: true } } };
  expect(inventory(corrected)).toEqual([{ part: "b", colour: 0, count: 2 }]);
});
