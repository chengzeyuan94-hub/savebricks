import { describe, expect, it } from "vitest";
import { checkModel, resolvePieces } from "../checker";
import { realCatalogue } from "../__fixtures__/catalogues";
import { checkLibraryCandidate } from "../library-checks";
import type { BoxCandidate } from "./types";
import { boxCandidates, BOX_SIZES, BOX_STYLES, generateBox, type BoxParameters } from "./box";

const catalogue = realCatalogue()!;
const candidates = boxCandidates(catalogue);
const example: BoxParameters = { size: "small", width: 6, depth: 6, layers: 2, wallThickness: 1,
  style: "solid", colours: [322], allowStackedPlates: false, maxPieces: 30 };

function ownersAt(box: BoxCandidate, level: number) {
  const map = new Map<string, number>();
  resolvePieces(box.model, catalogue).forEach(({ shape }, index) => {
    if (level >= shape.layer && level < shape.layer + shape.h)
      for (const [x, z] of shape.occupied) map.set(`${x},${z}`, index);
  });
  return map;
}

// Edges along the outer perimeter of a wall, as opposed to seams inside a solid floor.
function rimSeams(box: BoxCandidate, level: number) {
  const { width: w, depth: d } = box;
  const owner = ownersAt(box, level), edges = new Set<string>();
  function add(a: string, b: string) {
    if (owner.has(a) && owner.has(b) && owner.get(a) !== owner.get(b)) edges.add(`${a}/${b}`);
  }
  for (let x = 1; x < w; x++)
    for (const z of [0, d - 1]) add(`${x - 1},${z}`, `${x},${z}`);
  for (let z = 1; z < d; z++)
    for (const x of [0, w - 1]) add(`${x},${z - 1}`, `${x},${z}`);
  return edges;
}

describe("parametric storage boxes", () => {
  it.each(BOX_STYLES)("produces a usable %s in every size, with tied floor panels and staggered walls", style => {
    for (const size of Object.keys(BOX_SIZES) as BoxCandidate["size"][]) {
      const variants = candidates.filter(b => b.size === size && b.style === style);
      expect(variants.some(b => b.model.steps.flat().length <= b.maxPieces)).toBe(true);
      for (const b of variants) {
        expect(checkModel(b.model, catalogue).errors).toEqual([]);
        const floor = b.model.steps[0];
        expect(ownersAt(b, 0).size).toBe(b.width * b.depth);
        expect(floor.length).toBeLessThanOrEqual(4);
        expect(floor.every(p => p.layer === 0 && catalogue.parts.get(p.part)!.kind === "plate")).toBe(true);
        const bottomUp = b.model.steps.map(step => step.filter(p => p.layer <= 1)).filter(step => step.length);
        expect(checkModel({ ...b.model, steps: bottomUp }, catalogue).stats.components).toBe(1);
        const levels = [...new Set(b.model.steps.flat().map(p => p.layer))].filter(l => l > 0);
        let previous = new Set<string>();
        for (const level of levels) {
          const now = rimSeams(b, level);
          expect([...now].filter(edge => previous.has(edge)), `${b.model.id} ${b.variant} layer ${level}`).toEqual([]);
          previous = now;
        }
      }
    }
  });

  it("keeps colour fields and the staggered mosaic distinguishable", () => {
    const build = (style: "solid" | "stripe" | "bond") => generateBox({ ...example, style, colours: [14, 4, 15] }, catalogue);
    expect(new Set(build("solid").model.steps.flat().map(p => p.colour)).size).toBe(1);
    const stripe = build("stripe").model.steps.flat();
    expect(new Set(stripe.filter(p => p.layer === 1 || p.layer === 4).map(p => p.colour)).size).toBe(2);
    const bond = build("bond").model.steps.flat().filter(p => p.layer === 1 && p.z === 0 && p.rot === 0);
    expect(new Set(bond.map(p => p.colour)).size).toBeGreaterThan(1);
  });

  it("ties a contrasting divider into the rim and leaves a connected finger gap", () => {
    const b = generateBox({ ...example, style: "divider", colours: [322, 14, 15] }, catalogue);
    const low = ownersAt(b, 1), high = ownersAt(b, 4);
    expect(low.has("1,2")).toBe(true);
    expect(low.has("3,2")).toBe(true);
    expect(low.has("4,2")).toBe(false);
    expect(high.has("1,2")).toBe(true);
    expect(high.has("4,2")).toBe(false);
    expect(b.model.steps.flat()[high.get("1,2")!].colour).toBe(15);
    expect(b.model.steps.flat()[high.get("2,0")!].colour).toBe(14);
    expect(b.cavityCm).toEqual({ width: 3.2, depth: 3.2, height: 1.92 });
  });

  it("opens the front lip only above its stated usable height", () => {
    const b = generateBox({ ...example, style: "notch" }, catalogue);
    expect(b.notch).toEqual({ x: 2, width: 2, bottomLayer: 4 });
    expect(ownersAt(b, 3).has("2,0")).toBe(true);
    expect(ownersAt(b, 4).has("2,0")).toBe(false);
    expect(b.cavityCm.height).toBe(0.96);
  });

  it("can replace either one or all brick courses with three plate rows", () => {
    const brick = generateBox(example, catalogue);
    for (const plateCourses of [1, 2]) {
      const stacked = generateBox({ ...example, allowStackedPlates: true, plateCourses }, catalogue);
      expect(stacked.cavityCm).toEqual(brick.cavityCm);
      expect(stacked.model.steps.flat().filter(p => p.layer > 0 && catalogue.parts.get(p.part)!.h === 1)).toHaveLength(12 * plateCourses);
      expect(checkModel(stacked.model, catalogue).errors).toEqual([]);
    }
    expect(() => generateBox({ ...example, plateCourses: 1 }, catalogue)).toThrow();
  });

  it("builds double walls and derives dimensions from the actual outer footprint", () => {
    const b = generateBox({ ...example, width: 8, depth: 6, wallThickness: 2 }, catalogue);
    expect(b.cavityCm).toEqual({ width: 3.2, depth: 1.6, height: 1.92 });
    expect(ownersAt(b, 1).size).toBe(8 * 6 - 4 * 2);
    expect(checkModel(b.model, catalogue).errors).toEqual([]);
  });

  it("checks custom double walls, partial and full plate substitution for each style", () => {
    for (const style of BOX_STYLES) for (const plateCourses of [0, 1, 3]) {
      const box = generateBox({ ...example, size: "medium", style, width: 8, depth: 8, layers: 3,
        wallThickness: 2, allowStackedPlates: plateCourses > 0, plateCourses, maxPieces: 100 }, catalogue);
      expect(checkLibraryCandidate(box, catalogue).errors).toEqual([]);
    }
  });

  it("rejects unavailable dimensions, unknown colours and infeasible piece budgets", () => {
    for (const overrides of [{ width: 2 }, { colours: [] }, { colours: [100000] }, { layers: 1.5 },
      { layers: Number.MAX_SAFE_INTEGER }, { maxPieces: 10 }])
      expect(() => generateBox({ ...example, ...overrides }, catalogue)).toThrow();
  });
});
