import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkModel } from "./checker";
import { worldShape } from "./geometry";
import { expandFamily } from "./shapes";
import { shapeVolume, tileBestVariant, tileShape, TILER_BRICKS, TILER_PLATES } from "./tiler";
import { catalogues, repoRoot } from "./__fixtures__/catalogues";
import type { AdaptiveFamily, AdaptiveShape, Catalogue, Cell, InventoryItem, Model } from "./types";

const shapeDir = path.join(repoRoot, "models/adaptive");
const families: AdaptiveFamily[] = fs
  .readdirSync(shapeDir)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => expandFamily(JSON.parse(fs.readFileSync(path.join(shapeDir, f), "utf8"))));
const fam = (id: string) => families.find((f) => f.id === id)!;

/** Seam edges (between two pieces in one layer) that are also seams in the layer directly below. */
function coincidentSeams(model: Model, cat: Catalogue): number {
  const owner = new Map<string, number>();
  const layers = new Set<number>();
  model.steps.flat().forEach((p, i) => {
    layers.add(p.layer);
    for (const [x, z] of worldShape(cat.parts.get(p.part)!, p).occupied) owner.set(`${p.layer}:${x},${z}`, i);
  });
  const sorted = [...layers].sort((a, b) => a - b);
  let n = 0;
  for (const [k, i] of owner) {
    const [l, xz] = k.split(":");
    const [x, z] = xz.split(",").map(Number);
    const li = sorted.indexOf(Number(l));
    if (li === 0) continue;
    for (const [nx, nz] of [[x + 1, z], [x, z + 1]]) {
      const j = owner.get(`${l}:${nx},${nz}`);
      if (j === undefined || j === i) continue;
      const b1 = owner.get(`${sorted[li - 1]}:${x},${z}`);
      const b2 = owner.get(`${sorted[li - 1]}:${nx},${nz}`);
      if (b1 !== undefined && b2 !== undefined && b1 !== b2) n++;
    }
  }
  return n;
}

const plenty = (cat: Catalogue, n = 30): InventoryItem[] =>
  [...TILER_BRICKS, ...TILER_PLATES].filter((p) => cat.parts.has(p)).flatMap((part) => [{ part, colour: 4, count: n }, { part, colour: 15, count: n }]);

const typical: InventoryItem[] = [
  { part: "3003", colour: 4, count: 14 },
  { part: "3003", colour: 14, count: 10 },
  { part: "3001", colour: 4, count: 8 },
  { part: "3001", colour: 1, count: 8 },
  { part: "3004", colour: 15, count: 16 },
  { part: "3004", colour: 4, count: 8 },
  { part: "3002", colour: 2, count: 6 },
  { part: "3010", colour: 15, count: 8 },
  { part: "3005", colour: 14, count: 10 },
  { part: "3622", colour: 1, count: 6 },
  { part: "3020", colour: 72, count: 4 },
  { part: "3034", colour: 72, count: 2 },
];

/** strict checker passes; the table pieces are exactly step 1 (≤ 4); the shape is filled exactly */
function expectStrictValid(model: Model, cat: Catalogue, shape?: AdaptiveShape) {
  const r = checkModel(model, cat);
  expect(r.errors).toEqual([]);
  const table = model.steps.flat().filter((p) => p.layer === 0);
  expect(table.length).toBeLessThanOrEqual(4);
  expect(model.steps[0].filter((p) => p.layer === 0).length).toBe(table.length);
  for (const st of model.steps) expect(st.length).toBeLessThanOrEqual(4);
  if (shape) {
    const cells = model.steps.flat().reduce((s, p) => s + worldShape(cat.parts.get(p.part)!, p).occupied.length, 0);
    expect(cells).toBe(shape.layers.reduce((n, l) => n + l.cells.length, 0));
  }
}

describe("adaptive shape families", () => {
  it("has 5 parametric families with unique variant ids", () => {
    expect(families.map((f) => f.id)).toEqual(["house-shell", "pyramid", "stairs", "tower-small", "wall-small"]);
    const ids = families.flatMap((f) => f.variants.map((v) => v.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const f of families) {
      expect(f.variants.length).toBeGreaterThan(3);
      for (const v of f.variants) {
        expect(v.family).toBe(f.id);
        expect(v.label).toBeTruthy();
        expect(v.layers.every((l) => l.cells.length > 0)).toBe(true);
      }
    }
    console.log("variants per family: " + families.map((f) => `${f.id} ${f.variants.length}`).join(", "));
  });
});

describe.each(catalogues())("tiler (%s catalogue)", (_n, cat) => {
  for (const id of ["wall-small", "tower-small", "pyramid", "stairs", "house-shell"]) {
    it(`${id}: plenty of bricks → the largest variant, strict checker, staggered seams, one colour per region`, () => {
      const f = fam(id);
      const r = tileBestVariant(f, plenty(cat), cat);
      expect(r.ok).toBe(true);
      expect(r.missing).toEqual([]);
      const maxVol = Math.max(...f.variants.map(shapeVolume));
      expect(shapeVolume(r.variant)).toBe(maxVol);
      expect(r.model.id).toBe(r.variant.id);
      expectStrictValid(r.model, cat, r.variant);
      expect(coincidentSeams(r.model, cat)).toBe(r.coincidentSeams);
      expect(r.coincidentSeams).toBe(0);
      const perRegion = new Map<string, Set<unknown>>();
      for (const p of r.model.steps.flat()) {
        if (!perRegion.has(p.region!)) perRegion.set(p.region!, new Set());
        perRegion.get(p.region!)!.add(p.colour);
      }
      for (const set of perRegion.values()) expect(set.size).toBe(1);
    });
  }

  it("typical mixed pile: every family gives a strictly valid model; most are fully buildable", () => {
    const res = families.map((f) => tileBestVariant(f, typical, cat));
    for (const r of res) {
      expect(r.check.ok).toBe(true);
      expectStrictValid(r.model, cat, r.variant);
      console.log(
        `[${_n}] typical pile → ${r.variant.id} (${r.variant.label}): ok=${r.ok} pieces=${r.model.steps.flat().length} steps=${r.model.steps.length} seams=${r.coincidentSeams} missing=${r.missing.reduce((s, m) => s + m.count, 0)}`,
      );
    }
    expect(res.filter((r) => r.ok).length).toBeGreaterThanOrEqual(4);
  });

  it("layer 0 never has more than 4 pieces: a base that needs 5 is reported infeasible", () => {
    const cells: Cell[] = [];
    for (let x = 0; x < 10; x++) cells.push([x, 0], [x, 1]);
    const shape: AdaptiveShape = { id: "base5", name: "测试", unit: "brick", layers: [{ cells }, { cells }] };
    const only2x2: InventoryItem[] = [{ part: "3003", colour: 4, count: 20 }];
    const r = tileShape(shape, only2x2, cat);
    // only bricks of the tiler list are candidates; covering 20 cells with ≤ 4 pieces needs ≥ 2x4s
    expect(r.ok).toBe(false);
    if (r.model.steps.length) {
      // a proposal may use bigger bricks the pile lacks; it is still strictly valid
      expect(r.check.ok).toBe(true);
      expect(r.missing.length).toBeGreaterThan(0);
      expect(r.model.steps.flat().filter((p) => p.layer === 0).length).toBeLessThanOrEqual(4);
    }
    const wide: AdaptiveShape = { ...shape, layers: shape.layers.map(() => ({ cells: Array.from({ length: 40 }, (_, i) => [i, 0] as Cell) })) };
    const r2 = tileShape(wide, plenty(cat), cat);
    expect(r2.ok).toBe(false);
    expect(r2.reason).toBeTruthy();
  });

  it("wall seams: no seam runs straight through two courses", () => {
    const r = tileBestVariant(fam("wall-small"), typical, cat);
    expect(r.ok).toBe(true);
    expect(coincidentSeams(r.model, cat)).toBe(0);
  });

  it("falls back to mixed colours when no single colour covers a region", () => {
    const inv: InventoryItem[] = [
      { part: "3001", colour: 4, count: 3 },
      { part: "3001", colour: 1, count: 3 },
      { part: "3003", colour: 14, count: 4 },
      { part: "3003", colour: 2, count: 4 },
    ];
    const cells: Cell[] = [];
    for (let x = 0; x < 8; x++) cells.push([x, 0], [x, 1]);
    const shape: AdaptiveShape = { id: "w", name: "墙", unit: "brick", layers: [0, 1, 2].map(() => ({ cells, region: "w" })) };
    const r = tileShape(shape, inv, cat);
    expect(r.ok).toBe(true);
    expect(new Set(r.model.steps.flat().map((p) => p.colour)).size).toBeGreaterThan(1);
    expectStrictValid(r.model, cat, shape);
  });

  it("insufficient inventory: best partial variant with missing pieces", () => {
    const inv: InventoryItem[] = [{ part: "3005", colour: 4, count: 2 }, { part: "3024", colour: 4, count: 1 }];
    for (const f of families) {
      const r = tileBestVariant(f, inv, cat);
      expect(r.ok).toBe(false);
      if (r.model.steps.length) {
        expect(r.check.ok).toBe(true);
        const pieces = r.model.steps.flat().length;
        const missing = r.missing.reduce((n, m) => n + m.count, 0);
        expect(missing).toBe(pieces - r.assigned.flat().filter(Boolean).length);
        expect(missing).toBeGreaterThan(0);
      }
    }
  });

  it("plate shapes use plates; a plate base under bricks is placed first", () => {
    const cells: Cell[] = [];
    for (let x = 0; x < 6; x++) for (let z = 0; z < 4; z++) cells.push([x, z]);
    const shape: AdaptiveShape = { id: "pad", name: "垫子", unit: "plate", layers: [{ cells }, { cells }, { cells: cells.filter(([x]) => x > 0 && x < 5) }] };
    const r = tileShape(shape, plenty(cat, 6), cat);
    expect(r.ok).toBe(true);
    for (const p of r.model.steps.flat()) expect(cat.parts.get(p.part)!.kind).toBe("plate");
    expect(r.model.steps.flat().map((p) => p.layer)).toContain(2);
    expectStrictValid(r.model, cat, shape);
    // brick wall on a plate base: base at layer 0 (plates), bricks from layer 1
    const w = fam("wall-small").variants.find((v) => v.id === "wall-small-l8-h3-w2-p")!;
    const rw = tileShape(w, plenty(cat), cat);
    expect(rw.ok).toBe(true);
    for (const p of rw.model.steps.flat()) {
      const kind = cat.parts.get(p.part)!.kind;
      expect(kind).toBe(p.layer === 0 ? "plate" : "brick");
      if (p.layer > 0) expect((p.layer - 1) % 3).toBe(0);
    }
    expectStrictValid(rw.model, cat, w);
  });
});

describe.each(catalogues().filter(([n]) => n === "real"))("random small piles (%s catalogue)", (_n, cat) => {
  it("almost every pile of 15–40 random rectangular bricks/plates builds ≥ 1 adaptive model", () => {
    const moulds = [...TILER_BRICKS, ...TILER_PLATES].filter((p) => cat.parts.has(p));
    const colours = [0, 1, 2, 4, 14, 15, 71, 72];
    let seed = 20261127;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const N = 60;
    const atLeast = [0, 0, 0, 0];
    let tMax = 0;
    let tSum = 0;
    for (let k = 0; k < N; k++) {
      const n = 15 + Math.floor(rnd() * 26);
      const inv: InventoryItem[] = [];
      for (let i = 0; i < n; i++) inv.push({ part: moulds[Math.floor(rnd() * moulds.length)], colour: colours[Math.floor(rnd() * colours.length)], count: 1 });
      const t0 = performance.now();
      const res = families.map((f) => tileBestVariant(f, inv, cat));
      const dt = performance.now() - t0;
      tMax = Math.max(tMax, dt);
      tSum += dt;
      for (const r of res) if (r.model.steps.length) expect(r.check.ok).toBe(true);
      for (const r of res.filter((x) => x.ok)) expectStrictValid(r.model, cat, r.variant);
      const ok = res.filter((r) => r.ok).length;
      for (let m = 1; m <= 3; m++) if (ok >= m) atLeast[m]++;
    }
    const pct = (x: number) => `${x}/${N} (${((100 * x) / N).toFixed(1)}%)`;
    console.log(
      `random piles: ≥1 buildable ${pct(atLeast[1])}, ≥2 ${pct(atLeast[2])}, ≥3 ${pct(atLeast[3])}; all 5 families per pile: avg ${(tSum / N).toFixed(0)} ms, max ${tMax.toFixed(0)} ms`,
    );
    expect(atLeast[1] / N).toBeGreaterThanOrEqual(0.95);
  }, 120000);
});
