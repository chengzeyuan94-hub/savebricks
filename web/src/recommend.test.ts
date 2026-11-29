import "./target-review.cases";
import "./build-rematch.cases";
import "./inventory-counts.cases";
import "./photo-quality.cases";
import "./recognition-gateway.cases";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Detection, Model } from "./types";
import { assignedFixedMissing, colourPreviewGap, matchInventory, normaliseLibrary, recommend } from "./recommend";
import { expandFamily } from "@core/shapes";
import { checkModel } from "@core/checker";
import { realCatalogue } from "@core/__fixtures__/catalogues";
import { neededConfirmations } from "./uncertain";

const stock = (part: string, colour: number, count = 1) => ({ part, colour, count });
function uncertain(id: string, part: string, alternatives: string[], colour = 4) {
  const det: Detection = {
    id, part, colour, bbox: [0, 0, 1, 1], polygon: [], candidates: alternatives.map((p) => ({ part: p, score: .3 })),
    colour_candidates: [], confidence: .4, uncertain: true,
  };
  return { det, part, colour };
}

describe("target confirmation", () => {
  it("cannot count the same physical brick against two missing shapes", () => {
    const one = uncertain("one", "a", ["b"]);
    const missing = [stock("a", 4), stock("b", 4)];
    expect(neededConfirmations([one], missing, new Set())).toHaveLength(1);
    const two = uncertain("two", "a", []);
    const results = neededConfirmations([one, two], missing, new Set());
    expect(results.map((r) => [r.detection.det.id, r.choice.part])).toEqual([["one", "b"], ["two", "a"]]);
  });

  it("only asks about relevant missing shapes and plausible colours", () => {
    const d = uncertain("d", "a", ["b"]);
    expect(neededConfirmations([d], [stock("c", 4)], new Set())).toHaveLength(0);
    expect(neededConfirmations([d], [stock("b", 1)], new Set(["b|1"]))).toHaveLength(0);
    d.det.colour_candidates.push({ colour: 1, score: .4 });
    expect(neededConfirmations([d], [stock("b", 1)], new Set(["b|1"]))[0].choice).toEqual({ part: "b", colour: 1 });
  });

  it("reserves mandatory colours even when a flexible placement appears first", () => {
    const model: Model = {
      id: "test", name: "积木", steps: [[1,4].map((colour, x) => ({ part: "a", colour, x, z: 0, layer: 0, rot: 0 }))],
      partsList: [{ ...stock("a", 4), colourImportant: true }, stock("a", 1)],
    };
    expect(matchInventory(model, [stock("a", 1, 2)]).assignment).toEqual([[1, 1]]);
    const confirmed = matchInventory(model, [stock("a", 4), stock("a", 5)]);
    expect(confirmed.buildable).toBe(true);
    expect(confirmed.assignment).toEqual([[5, 4]]);
    expect(confirmed.exactColourShare).toBe(.5);
  });
});

it("finds a checked four-piece variant when the closest sibling falls below the size minimum", () => {
  const cat = realCatalogue()!;
  const family = expandFamily({ id: "pyramid", name: "金字塔", generator: "pyramid",
    params: [{ base: [4], unit: ["plate"], tier: [1,2] }],
  });
  const inventory = [stock("3020", 71), stock("3666", 29), stock("3460", 15), stock("3031", 322), stock("4286", 19)];
  const result = recommend(inventory, { models: [], families: [family] }, cat);
  expect(result.ready).toHaveLength(0);
  expect(result.all).toHaveLength(1);
  expect(result.almost).toHaveLength(1);
  const [plan] = result.almost;
  expect(plan.match.pieces).toBe(4);
  expect(plan.match.missingCount).toBe(3);
  expect(plan.match.assigned.flat().filter(Boolean)).toHaveLength(1);
  expect(checkModel(plan.model, cat).ok).toBe(true);

  const onlyMini = { ...family, variants: [family.variants[0]] };
  expect(recommend(inventory, { models: [], families: [onlyMini] }, cat).all).toHaveLength(0);
});

it("uses the dominant available region colour when one mould prevents a fully uniform wall", () => {
  const model: Model = {
    id: "wall", name: "背墙", steps: [[["a", 14], ["a", 14], ["b", 14], ["c", 14]].map(([part, colour], x) => ({
      part: String(part), colour: Number(colour), x, z: 0, layer: 0, rot: 0, region: "wall",
    }))],
  };
  const inventory = [stock("a", 14), stock("a", 4, 2), stock("b", 4), stock("c", 1)];
  const result = matchInventory(model, inventory);
  expect(result.assignment).toEqual([[4, 4, 4, 1]]);
  expect(result.buildable).toBe(true);
  expect(result.exactColourShare).toBe(0);
  const critical = { ...model, partsList: [{ ...stock("a", 14, 2), colourImportant: true }] };
  const strict = matchInventory(critical, inventory);
  expect(strict.missing).toEqual([]);
  expect(strict.assignment[0].slice(0, 2)).toEqual([14, 4]);
  expect(strict.assigned[0].slice(0, 2)).toEqual([true, true]);
});

describe("product colour status and small-pile tiers", () => {
  const cat = realCatalogue()!;
  const make = (id: string, count: number, region?: string): Model => ({
    id, name: id, steps: [Array.from({ length: count }, (_, x) => ({ part: "3004", x, z: 0, layer: 0, rot: 0, colour: 14, region }))],
  });
  const classify = (model: Model, n: number) => recommend([stock("3004", 4, n)], { models: [model], families: [] }, cat).all[0];
  it("keeps flexible substitutions green, and flags only actual changes", () => {
    const model = make("wall", 2, "wall");
    expect(classify(model, 2)).toMatchObject({ colourStatus: "ready", substituted: true });
    expect(recommend([stock("3004", 14, 2)], { models: [model], families: [] }, cat).exact[0].substituted).toBe(false);
  });
  it("uses the picture region fallback and lets an explicit false override it", () => {
    const model = make("picture", 2, "picture");
    expect(classify(model, 2)).toMatchObject({ colourStatus: "alternate", confirmationMissing: [stock("3004", 14, 2)], match: { buildable: true, missing: [] } });
    expect(classify({ ...model, partsList: [{ ...stock("3004", 14, 2), colourImportant: false }] }, 2).colourStatus).toBe("ready");
    expect(classify({ ...make("logo", 2), colourImportant: true }, 2).colourStatus).toBe("alternate");
    expect(classify(model, 1)).toMatchObject({ colourStatus: "missing", match: { missing: [stock("3004", 14)], missingCount: 1 } });
  });
  it("protects only the critical picture placement when the same mould and colour repeat elsewhere", () => {
    const model = make("picture", 2, "wall");
    model.steps[0][1].region = "picture";
    const plan = recommend([stock("3004", 14), stock("3004", 4)], { models: [model], families: [] }, cat).exact[0];
    expect(plan.match.assignment).toEqual([[4, 14]]);
  });
  it("keeps the closest larger plan's exact missing parts and excludes larger ready plans from the small tier", () => {
    const lib = { models: [make("eight", 8), make("ten", 10), make("eleven", 11)], families: [] };
    const limited = recommend([stock("3004", 4, 8)], lib, cat);
    expect(limited.smallTiers?.immediate.map(p => p.model.id)).toEqual(["eight"]);
    expect(limited.smallTiers?.next).toMatchObject({ key: "f:ten", match: { missing: [stock("3004", 14, 2)] } });
    expect(recommend([stock("3004", 4, 10)], lib, cat).smallTiers).toBeUndefined();
  });
});

it("allocates the explicit eye role before the identical body swatch, including after a saved build is restored", () => {
  const placement = { part: "3004", colour: 14, x: 0, z: 0, rot: 0 as const, layer: 0 };
  const model: Model = { id: "role", name: "眼和身体", steps: [[placement], [placement], [placement]],
    colourPolicy: { regions: { body: { colourImportant: false }, eye: { colourImportant: true } },
      placementRegions: [["body"], ["eye"], ["body"]] } };
  const lib = { models: [model], families: [] }, cat = realCatalogue()!;
  const green = recommend([stock("3004", 4), stock("3004", 14), stock("3004", 1)], lib, cat).exact[0];
  expect(green.substituted).toBe(true);
  expect(green.match.assignment[1]).toEqual([14]);
  expect(colourPreviewGap(model, green.match)).toBe(1);
  const restored = JSON.parse(JSON.stringify(green));
  expect(colourPreviewGap(restored.model, restored.match)).toBe(1);
  const uniform = recommend([stock("3004", 4, 2), stock("3004", 14)], lib, cat).exact[0];
  expect(uniform.match.assignment).toEqual([[4], [14], [4]]);
  expect(colourPreviewGap(model, uniform.match)).toBe(0);
  const blue = recommend([stock("3004", 4, 3)], lib, cat).alternate[0];
  expect(blue.confirmationMissing).toEqual([stock("3004", 14)]);
  expect(blue.match.missing).toEqual([]);
  expect(colourPreviewGap(model, blue.match)).toBe(0);
  const partial = recommend([stock("3004", 4, 2)], lib, cat).almost[0];
  expect(partial.confirmationMissing).toEqual([stock("3004", 14)]);
  expect(partial.match.missingCount).toBe(1);
});

it("places an alternate large model among physically ready plans, even when a small plan has its design colours", () => {
  const p = { part: "3004", x: 0, z: 0, layer: 0, rot: 0 as const, colour: 4 };
  const small = { id: "eight", name: "八", steps: [Array(8).fill(p)] };
  const large: Model = { id: "nine", name: "九", steps: [[...Array(8).fill(p), { ...p, colour: 14, region: "picture" }]] };
  const blueSmall = { ...large, id: "blue-small", steps: [[{ ...p, colour: 14, region: "picture" }]] };
  const lib = { models: [small, large, blueSmall], families: [] };
  const full = recommend([stock("3004", 4, 9)], lib, realCatalogue()!);
  expect(full.smallTiers).toBeUndefined();
  const blue = full.ready.find(plan => plan.key === "f:nine")!;
  expect(blue).toMatchObject({ colourStatus: "alternate", fixedMissing: [stock("3004", 14)], match: { buildable: true, missing: [] } });
  expect(assignedFixedMissing(blue.model, blue.match)).toEqual(blue.fixedMissing);

  const limited = recommend([stock("3004", 4, 8)], lib, realCatalogue()!);
  expect(limited.smallTiers?.immediate.map(plan => plan.key)).toEqual(["f:eight", "f:blue-small"]);
  expect(limited.smallTiers?.next).toMatchObject({ key: "f:nine", colourStatus: "missing", match: { missingCount: 1 } });
  expect(limited.smallTiers?.nextMissing).toEqual(limited.smallTiers?.next?.match.missing);
});

describe("published library placement colours", () => {
  const index = JSON.parse(readFileSync(new URL("../public/library/index.json", import.meta.url), "utf8"));
  const { models } = normaliseLibrary(index, {});
  const cat = realCatalogue()!;
  const recipes = models.map(model => {
    const policy = model.colourPolicy!;
    if (!model.partsList?.length) throw new Error("Published drawing has no BOM: " + model.id);
    const inventory = model.partsList.map(row => ({
      part: row.part, colour: row.colour === "any" ? 71 : row.colour, count: row.count,
    }));
    const pieces = model.steps.flatMap((row, si) => row.map((p, pi) => ({
      part: p.part, colour: p.colour === "any" ? 71 : p.colour,
      region: policy.placementRegions[si][pi],
    })));
    const flexibleColours = new Map<string, Set<number>>();
    for (const piece of pieces) {
      if (policy.regions[piece.region].colourImportant) continue;
      const palette = flexibleColours.get(piece.region) ?? new Set<number>();
      palette.add(piece.colour);
      flexibleColours.set(piece.region, palette);
    }
    const removeAt = pieces.findIndex(p => (flexibleColours.get(p.region)?.size ?? 0) > 1);
    return { id: model.id, model, pieces, inventory, removeAt };
  });
  const multicolour = recipes.filter(recipe => recipe.removeAt >= 0);

  it("covers at least the original 180 drawings and 41 authored multicolour cases", () => {
    expect(recipes.length).toBeGreaterThanOrEqual(180);
    expect(multicolour.length).toBeGreaterThanOrEqual(41);
  });

  it.each(recipes)("keeps every authored placement with the original inventory — $id", ({ model, inventory }) => {
    const [plan] = recommend(inventory, { models: [model], families: [] }, cat).all;
    expect(plan.substituted).toBe(false);
    expect(plan.colourStatus).toBe("ready");
    expect(plan.match.missing).toEqual([]);
    expect(plan.match.assignment).toEqual(model.steps.map(row => row.map(p => p.colour)));
    expect(colourPreviewGap(model, plan.match)).toBe(0);
  });

  it.each(multicolour)("reports the removed flexible-region brick and its colour — $id", ({ model, pieces, inventory: bom, removeAt }) => {
    const removed = pieces[removeAt];
    const line = bom.findIndex(row => row.part === removed.part && row.colour === removed.colour && row.count > 0);
    expect(line, "The removed placement must exist in the published BOM").toBeGreaterThanOrEqual(0);
    const inventory = bom.map((row, i) => i === line ? { ...row, count: row.count - 1 } : row);
    const [plan] = recommend(inventory, { models: [model], families: [] }, cat).all;
    expect(plan.match.missingCount).toBe(1);
    expect(plan.match.missing).toEqual([{ part: removed.part, colour: removed.colour, count: 1 }]);
    expect(plan.confirmationMissing).toEqual(plan.match.missing);
    expect(plan.match.assignment.flat().every(c => Number.isInteger(c) && cat.colours.has(c))).toBe(true);
  });
});
