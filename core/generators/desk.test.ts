import { describe, expect, it } from "vitest";
import { realCatalogue } from "../__fixtures__/catalogues";
import { resolvePieces } from "../checker";
import { checkLibraryCandidate } from "../library-checks";
import { TILER_BRICKS, TILER_PLATES } from "../tiler";
import { deskCandidates } from "./desk";
import type { UtilityCandidate } from "./types";

const cat = realCatalogue()!;
const designs = deskCandidates(cat);
const family = (name: string) => designs.filter(c => c.style === name);

function heights(c: UtilityCandidate) {
  const tops = new Map<string, number>();
  for (const { shape } of resolvePieces(c.model, cat)) for (const xy of shape.occupied)
    tops.set(xy.join(","), Math.max(tops.get(xy.join(",")) ?? 0, shape.layer + shape.h));
  return (x: number, z: number) => tops.get(`${x},${z}`) ?? 0;
}

describe("desktop families", () => {
  it("publishes distinct dimensions or working profiles in each family", () => {
    expect(new Set(designs.map(c => c.model.id)).size).toBe(18);
    const ids = new Set([...TILER_BRICKS, ...TILER_PLATES]);
    for (const c of designs) {
      expect(checkLibraryCandidate(c, cat).errors, c.model.id).toEqual([]);
      expect(c.model.steps.flat().every(p => ids.has(p.part))).toBe(true);
      expect(c.series).toBe("B");
      expect(c.family).toBe("desk-" + c.style);
      expect(c.variantLabel).toBeTruthy();
    }
    for (const style of new Set(designs.map(c => c.style))) {
      expect(family(style).length).toBeGreaterThanOrEqual(2);
      expect(family(style).length).toBeLessThanOrEqual(4);
    }
    expect(designs.filter(c => c.model.steps.flat().some(p => p.part === "3002")).length).toBeGreaterThanOrEqual(5);
  });

  it("leaves a phone slot behind a full one-brick front stop and builds the specified risers", () => {
    for (const c of family("phone")) {
      const at = heights(c), risers = c.features!.riserPositionsStuds as number[];
      for (let x = 0; x < c.width; x++) {
        expect(at(x, 0)).toBe(4);
        expect(at(x, 1)).toBe(1);
        risers.forEach((z, i) => expect(at(x, z)).toBe(1 + 3 * (i + 1)));
      }
      expect(c.features!.stability).toBe("待验证");
    }
  });

  it("leaves every cable channel exactly one stud wide", () => {
    for (const c of family("cable")) {
      const at = heights(c);
      const row = Array.from({ length: c.width }, (_, x) => at(x, 1) > 2 ? "#" : ".").join("");
      expect(row.startsWith("#") && row.endsWith("#")).toBe(true);
      expect(row.includes("..")).toBe(false);
      expect(row.match(/\./g)).toHaveLength(c.features!.slots as number);
      expect(c.features!.cableGrip).toBe("待验证");
    }
  });

  it("gives each pencil two aligned notched rests with open space in between", () => {
    for (const c of family("pen-rest")) {
      const at = heights(c);
      const contour = (z: number) => Array.from({ length: c.width }, (_, x) => at(x, z) > 2 ? "#" : ".").join("");
      expect(contour(0)).toBe(contour(c.depth - 1));
      expect(contour(0).match(/\.+/g)!.map(g => g.length)).toEqual(c.features!.slotWidthsStuds);
      expect(at(1, Math.floor(c.depth / 2))).toBe(0);
    }
  });

  it("makes shallow trays with a complete plate floor and an unbroken brick-height rim", () => {
    for (const c of family("tray")) {
      const at = heights(c);
      for (let x = 0; x < c.width; x++) for (let z = 0; z < c.depth; z++)
        expect(at(x, z)).toBe(x === 0 || x === c.width - 1 || z === 0 || z === c.depth - 1 ? 4 : 1);
    }
  });

  it("keeps joined pencil cups separate, open, and at the advertised heights", () => {
    for (const c of family("pen-cups")) {
      const at = heights(c), widths = c.features!.cupWidthsStuds as number[], levels = c.features!.cupHeightsBricks as number[];
      const xs = c.features!.cupX as number[], zs = c.features!.cupZ as number[], ds = c.features!.cupDepthsStuds as number[];
      expect(new Set(levels).size).toBeGreaterThan(1);
      for (const [i, width] of widths.entries()) {
        for (let x = xs[i]; x < xs[i] + width; x++) {
          expect(at(x, zs[i] - 1)).toBeGreaterThanOrEqual(1 + 3 * levels[i]);
          for (let z = zs[i]; z < zs[i] + ds[i]; z++) expect(at(x, z)).toBe(1);
        }
        expect(at(xs[i] - 1, zs[i])).toBeGreaterThanOrEqual(1 + levels[i] * 3);
      }
    }
  });
});
