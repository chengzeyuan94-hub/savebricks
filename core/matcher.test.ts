import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { checkModel } from "./checker";
import { matchLibrary } from "./matcher";
import { expandFamily } from "./shapes";
import { fixtureCatalogue, realCatalogue, repoRoot } from "./__fixtures__/catalogues";
import type { InventoryItem, Model, Placement } from "./types";

const cat = fixtureCatalogue();
const P = (part: string, colour: Placement["colour"], layer: number, region?: string): Placement => ({
  part,
  colour,
  x: 0,
  z: 0,
  layer,
  rot: 0,
  ...(region ? { region } : {}),
});
const stack = (id: string, parts: Placement[]): Model => ({ id, name: id, steps: parts.map((p) => [p]) });

describe("matcher", () => {
  const tower = stack("red-tower", [P("3003", 4, 0, "body"), P("3003", 4, 3, "body"), P("3003", 4, 6, "body"), P("3003", 4, 9, "body")]);

  it("buildable with exact colours", () => {
    const [r] = matchLibrary([{ part: "3003", colour: 4, count: 4 }], [tower], cat);
    expect(r.buildable).toBe(true);
    expect(r.missing).toEqual([]);
    expect(r.missingCount).toBe(0);
    expect(r.assignment).toEqual([[4], [4], [4], [4]]);
    expect(r.exactColourShare).toBe(1);
    expect(r.inventoryShare).toBe(1);
  });

  it("missing pieces are listed by mould with the designer colour (only 1–3 → nearly buildable)", () => {
    const [r] = matchLibrary([{ part: "3003", colour: 4, count: 2 }, { part: "3001", colour: 1, count: 6 }], [tower], cat);
    expect(r.buildable).toBe(false);
    expect(r.missing).toEqual([{ part: "3003", colour: 4, count: 2 }]);
    expect(r.nearlyBuildable).toBe(true);
    expect(r.assigned).toEqual([[true], [true], [false], [false]]);
    const [r0] = matchLibrary([], [tower], cat);
    expect(r0.missingCount).toBe(4);
    expect(r0.nearlyBuildable).toBe(false);
  });

  it("substitutes one consistent colour per region", () => {
    const m = stack("house", [
      P("3003", 4, 0, "body"),
      P("3003", 4, 3, "body"),
      P("3003", 4, 6, "body"),
      P("3001", 4, 9, "body"),
      P("3001", 4, 12, "body"),
      P("3004", 1, 15, "roof"),
      P("3004", 1, 18, "roof"),
    ]);
    const inv: InventoryItem[] = [
      { part: "3003", colour: 4, count: 2 }, // not enough red for the body
      { part: "3003", colour: 14, count: 3 },
      { part: "3003", colour: 2, count: 5 },
      { part: "3001", colour: 14, count: 2 },
      { part: "3001", colour: 2, count: 1 }, // green cannot cover the whole body
      { part: "3004", colour: 1, count: 2 },
    ];
    const [r] = matchLibrary(inv, [m], cat);
    expect(r.buildable).toBe(true);
    expect(r.assignment.flat()).toEqual([14, 14, 14, 14, 14, 1, 1]);
    expect(r.exactColourShare).toBeCloseTo(2 / 7);
  });

  it("splits a region only when no single colour covers it, designer colour first", () => {
    const m = stack("split", [P("3003", 4, 0, "a"), P("3003", 4, 3, "a"), P("3003", 4, 6, "a")]);
    const [r] = matchLibrary(
      [
        { part: "3003", colour: 4, count: 1 },
        { part: "3003", colour: 15, count: 2 },
      ],
      [m],
      cat,
    );
    expect(r.buildable).toBe(true);
    expect(r.assignment.flat()).toEqual([4, 15, 15]);
  });

  it('"any" placements take the most available colour, consistent per region', () => {
    const m = stack("anyc", [P("3003", "any", 0, "r"), P("3003", "any", 3, "r"), P("3001", "any", 6, "r")]);
    const inv: InventoryItem[] = [
      { part: "3003", colour: 4, count: 2 },
      { part: "3001", colour: 4, count: 1 },
      { part: "3003", colour: 15, count: 9 }, // most units, but no white 2x4
      { part: "3003", colour: 1, count: 5 },
      { part: "3001", colour: 1, count: 3 },
    ];
    const [r] = matchLibrary(inv, [m], cat);
    expect(r.assignment.flat()).toEqual([1, 1, 1]);
    expect(r.exactColourShare).toBe(1);
  });

  it("placements without region are grouped by designer colour", () => {
    const m = stack("noregion", [P("3003", 4, 0), P("3003", 4, 3), P("3003", 14, 6)]);
    const [r] = matchLibrary(
      [
        { part: "3003", colour: 2, count: 2 },
        { part: "3003", colour: 15, count: 1 },
        { part: "3003", colour: 14, count: 1 },
      ],
      [m],
      cat,
    );
    expect(r.assignment.flat()).toEqual([2, 2, 14]);
  });

  it("ranks buildable first, then share of inventory used, then exact colours", () => {
    const small = stack("small", [P("3003", 4, 0), P("3003", 4, 3)]);
    const big = stack("big", [P("3003", 4, 0), P("3003", 4, 3), P("3003", 4, 6)]);
    const bigBlue = stack("big-blue", [P("3003", 1, 0), P("3003", 1, 3), P("3003", 1, 6)]);
    const huge = stack("huge", [0, 3, 6, 9, 12, 15].map((l) => P("3003", 4, l)));
    const res = matchLibrary([{ part: "3003", colour: 4, count: 4 }], [small, huge, bigBlue, big], cat);
    expect(res.map((r) => r.modelId)).toEqual(["big", "big-blue", "small", "huge"]);
    expect(res.map((r) => r.buildable)).toEqual([true, true, true, false]);
    expect(res[0].inventoryShare).toBe(0.75);
    expect(res[1].exactColourShare).toBe(0);
  });

  it("ignores unknown parts and non-positive counts in the inventory", () => {
    const [r] = matchLibrary(
      [
        { part: "3003", colour: 4, count: 4 },
        { part: "other", colour: 4, count: 10 },
        { part: "3001", colour: 4, count: 0 },
      ],
      [tower],
      cat,
    );
    expect(r.inventoryShare).toBe(1);
  });

  it("adds the best variant of each adaptive family when fewer than 3 fixed models are buildable", () => {
    const real = realCatalogue() ?? cat;
    const families = fs
      .readdirSync(path.join(repoRoot, "models/adaptive"))
      .filter((f) => f.endsWith(".json"))
      .map((f) => expandFamily(JSON.parse(fs.readFileSync(path.join(repoRoot, "models/adaptive", f), "utf8"))));
    const inv: InventoryItem[] = [
      { part: "3001", colour: 4, count: 8 },
      { part: "3003", colour: 4, count: 8 },
      { part: "3004", colour: 15, count: 6 },
      { part: "3020", colour: 1, count: 4 },
    ];
    const res = matchLibrary(inv, [tower], real, { adaptive: families });
    const adaptive = res.filter((r) => r.adaptive);
    expect(adaptive.length).toBeGreaterThanOrEqual(1);
    for (const a of adaptive) {
      expect(a.family).toBeTruthy();
      expect(a.label).toBeTruthy();
      expect(a.model!.steps.flat().length).toBe(a.pieces);
      // strict checker: every offered adaptive model is structurally valid
      expect(checkModel(a.model!, real).ok).toBe(true);
    }
    expect(adaptive.some((a) => a.buildable)).toBe(true);
    expect(res[0].adaptive).toBe(true);
    // with ≥ 3 buildable fixed models no adaptive fill happens
    const three = [tower, { ...tower, id: "t2" }, { ...tower, id: "t3" }];
    expect(matchLibrary([{ part: "3003", colour: 4, count: 4 }], three, real, { adaptive: families }).some((r) => r.adaptive)).toBe(false);
  });

  it("200 inventory items × 200 models in < 100 ms", () => {
    const real = realCatalogue() ?? cat;
    const parts = real.partList.map((p) => p.id);
    const colours = real.colourList.map((c) => c.code);
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)];
    const inv: InventoryItem[] = [];
    const seen = new Set<string>();
    while (inv.length < 200) {
      const it = { part: pick(parts), colour: pick(colours), count: 1 + Math.floor(rnd() * 6) };
      const k = `${it.part}|${it.colour}`;
      if (seen.has(k)) continue;
      seen.add(k);
      inv.push(it);
    }
    const models: Model[] = [];
    for (let m = 0; m < 200; m++) {
      const steps: Placement[][] = [];
      const n = 20 + Math.floor(rnd() * 41);
      for (let i = 0; i < n; i += 4) {
        const st: Placement[] = [];
        for (let k = i; k < Math.min(n, i + 4); k++) {
          st.push({ part: pick(parts), colour: rnd() < 0.1 ? "any" : pick(colours), x: k, z: 0, layer: 0, rot: 0, region: rnd() < 0.5 ? `r${k % 4}` : undefined });
        }
        steps.push(st);
      }
      models.push({ id: `m${m}`, name: `m${m}`, steps });
    }
    const c0 = performance.now();
    matchLibrary(inv, models, real); // first (cold) call
    const cold = performance.now() - c0;
    const t0 = performance.now();
    const res = matchLibrary(inv, models, real);
    const dt = performance.now() - t0;
    console.log(`matcher: 200 inventory items × 200 models (${models.reduce((s, m) => s + m.steps.flat().length, 0)} placements): cold ${cold.toFixed(1)} ms, warm ${dt.toFixed(1)} ms`);
    expect(res.length).toBe(200);
    expect(cold).toBeLessThan(100);
    expect(dt).toBeLessThan(100);
  });
});
