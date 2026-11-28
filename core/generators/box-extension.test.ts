import { expect, it } from "vitest";
import { realCatalogue } from "../__fixtures__/catalogues";
import { checkLibraryCandidate } from "../library-checks";
import { BOX_SIZES, extendedBoxCandidates, volumeTier } from "./box";
import type { BoxCandidate } from "./types";

const cat = realCatalogue()!;
const candidates = extendedBoxCandidates(cat);
const accepted = candidates.filter(c => checkLibraryCandidate(c, cat).ok);
const check = (c: BoxCandidate) => checkLibraryCandidate(c, cat).errors.map(e => e.code);

it("covers all six new families and keeps an eligible model per publication slot", () => {
  expect(new Set(accepted.map(c => c.model.id)).size).toBe(18);
  expect(new Set(accepted.map(c => c.family)).size).toBe(6);
  for (const c of candidates) {
    expect(c.size).toBe(volumeTier(c.width, c.depth, c.layers));
    expect(c.maxPieces).toBe(BOX_SIZES[c.size].maxPieces);
    expect(check(c).filter(code => code !== "piece_limit")).toEqual([]);
  }
});

it("builds plate-wall bins from plates alone at the same brick pitch", () => {
  const models = accepted.filter(c => c.family === "box-plate-wall");
  expect(models).toHaveLength(3);
  for (const c of models) {
    expect(c.model.steps.flat().every(p => cat.parts.get(p.part)!.h === 1)).toBe(true);
    expect(Math.max(...c.model.steps.flat().map(p => p.layer)) + 1).toBe(1 + 3 * c.layers);
  }
});

it("describes four independent enclosures, or two joined bins with different rim levels", () => {
  for (const c of accepted.filter(c => c.compartments)) {
    const pockets = c.compartments!;
    if (c.family === "box-four-grid") {
      expect(pockets).toHaveLength(4);
      expect([c.width, c.depth]).toEqual([8, 8]);
    } else {
      expect(pockets).toHaveLength(2);
      expect(pockets[1].layers).toBeGreaterThan(pockets[0].layers);
    }
    const largest = [...pockets].sort((a, b) => b.width * b.depth * b.layers - a.width * a.depth * a.layers)[0];
    expect(c.cavityCm.width).toBeCloseTo(largest.width * 0.8);
    expect(c.cavityCm.depth).toBeCloseTo(largest.depth * 0.8);
    expect(c.cavityCm.height).toBeCloseTo(largest.layers * 0.96);
  }
});

it("rejects overlapping cells, missing divider walls, sealed compartments and false rim heights", () => {
  const quad = accepted.find(c => c.family === "box-four-grid")!;
  const overlapping = structuredClone(quad);
  overlapping.compartments![1] = overlapping.compartments![0];
  expect(check(overlapping)).toContain("box_compartments");
  const gap = structuredClone(quad);
  const [divider] = gap.model.steps.flat().filter(p => p.layer === 1 && (p.x === 3 || p.z === 3));
  expect(divider).toBeDefined();
  gap.model.steps = gap.model.steps.map(step => step.filter(p => p !== divider));
  expect(check(gap)).toContain("box_compartments");
  const cover = structuredClone(quad);
  cover.model.steps.push([{ x: 1, z: 1, part: "3022", rot: 0, layer: 1 + quad.layers * 3, colour: 15 }]);
  expect(check(cover)).toContain("box_compartments");
  const short = structuredClone(accepted.find(c => c.family === "box-stepped")!);
  short.compartments![0].layers++;
  expect(check(short)).toContain("box_compartments");
});
