import { describe, expect, it } from "vitest";
import { realCatalogue } from "../__fixtures__/catalogues";
import { resolvePieces } from "../checker";
import { cellKey, cellLayerKey } from "../geometry";
import { checkLibraryCandidate } from "../library-checks";
import { baseCandidates, generateBase, type BaseStyle } from "./base";
import type { BaseCandidate } from "./types";

const catalogue = realCatalogue()!;
const styles: BaseStyle[] = ["arch", "garden", "stairs", "frame", "eaves"];

function geometry(base: BaseCandidate) {
  const occupied = new Set<string>();
  const deckStuds = new Map<string, number>();
  for (const { shape, placement } of resolvePieces(base.model, catalogue)) {
    for (const [x, z] of shape.occupied) {
      for (let y = shape.layer; y < shape.layer + shape.h; y++) occupied.add(cellLayerKey(x, z, y));
    }
    if (shape.layer === 0 || placement.region === "deck-bridge") {
      for (const [x, z] of shape.top) deckStuds.set(cellKey(x, z), shape.layer + shape.h);
    }
  }
  return {
    solid: (x: number, z: number, y: number) => occupied.has(cellLayerKey(x, z, y)),
    freeStud: (x: number, z: number) => {
      const y = deckStuds.get(cellKey(x, z));
      return y !== undefined && !occupied.has(cellLayerKey(x, z, y));
    },
  };
}

describe.each(styles)("底座 %s", style => {
  it.each([1, 2, 3] as const)("%i 人的每种高矮、配色都合格，站位有两排连续凸点", figures => {
    for (const tall of [false, true]) for (const alternatePalette of [false, true]) {
      const base = generateBase({ style, figures, tall, alternatePalette }, catalogue);
      const result = checkLibraryCandidate(base, catalogue);
      expect(result.errors).toEqual([]);
      expect(result.stats.pieces).toBeLessThanOrEqual(20);
      expect(result.stats.bounds).toEqual({ minX: 0, maxX: base.width - 1, minZ: 0, maxZ: base.depth - 1 });
      expect(base.loadVerification).toBe("待验证");
      expect(base.magnet.verification).toBe("待验证");
      expect(base.magnet.suggestion).toContain("10 毫米");
      const { freeStud } = geometry(base);
      const start = style === "garden" ? 1 : 0;
      for (let x = start; x < start + 4 * figures; x++) {
        for (let z = start; z < start + 2; z++) expect(freeStud(x, z)).toBe(true);
      }
    }
  });
});

it("拱肩朝门洞中央伸出，两边有连续的砖门墩", () => {
  const base = generateBase({ style: "arch", figures: 2 }, catalogue);
  const back = base.depth - 1;
  const { solid } = geometry(base);
  const slopes = base.model.steps.flat().filter(p => p.part === "3665");
  expect(slopes.map(p => [p.x, p.rot])).toEqual([[1, 90], [base.width - 3, 270]]);
  expect(solid(1, back, 1)).toBe(true);
  expect(solid(2, back, 1)).toBe(false);
  expect(solid(base.width / 2, back, slopes[0].layer + 3)).toBe(true);
});

it.each([1, 2, 3] as const)("花坛的盲盒底面尺寸和四边围挡来自实际格子（%i 人）", figures => {
  const base = generateBase({ style: "garden", figures }, catalogue);
  const { solid, freeStud } = geometry(base);
  expect(base.figureFootprintCm).toEqual({ width: figures * 32 / 10, depth: (base.depth - base.wallDepth - 1) * 8 / 10 });
  for (let x = 0; x < base.width; x++) for (let z = 0; z < base.depth; z++) {
    const rim = x === 0 || x === base.width - 1 || z === 0 || z >= base.depth - base.wallDepth;
    expect(rim ? solid(x, z, 1) : freeStud(x, z)).toBe(true);
  }
  expect(base.model.steps.flat().filter(p => p.part === "4032")).toHaveLength(2);
});

it("台阶的背墙从左向右升高，宽款留出三人站位", () => {
  const base = generateBase({ style: "stairs", figures: 3 }, catalogue);
  const { solid } = geometry(base);
  const tops = Array.from({ length: base.width }, (_, x) => {
    let y = 0;
    while (solid(x, base.depth - 1, y)) y++;
    return y;
  });
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  expect(new Set(tops).size).toBe(3);
});

it("相框的窗孔由两根立柱和上下横梁围合", () => {
  const base = generateBase({ style: "frame", figures: 2 }, catalogue);
  const { solid } = geometry(base);
  const back = base.depth - 1;
  for (const [x, y] of [[0, 7], [base.width - 1, 7], [3, 6], [3, 13]]) {
    expect(solid(x, back, y)).toBe(true);
  }
  expect(solid(3, back, 7)).toBe(false);
});

it("小屋檐从背墙伸出一格，屋顶两端的斜坡向外", () => {
  const base = generateBase({ style: "eaves", figures: 1 }, catalogue);
  const { solid } = geometry(base);
  const z = base.depth - 2;
  expect(solid(2, z, 6)).toBe(false);
  expect(solid(2, z, 7)).toBe(true);
  expect(base.model.steps.flat().filter(p => p.part === "3040").map(p => p.rot)).toEqual([270, 90]);
});

it("两档各五种固定款式，各款有独立的候选参数", () => {
  const candidates = baseCandidates(catalogue);
  expect(new Set(candidates.map(c => c.model.id)).size).toBe(10);
  expect(new Set(candidates.map(c => [c.model.id, c.variant].join("/"))).size).toBe(candidates.length);
  for (const size of ["A", "B"] as const) {
    expect(new Set(candidates.filter(c => c.size === size).map(c => c.style))).toEqual(new Set(styles));
  }
  expect(new Set(candidates.filter(c => c.size === "B").map(c => c.figures))).toEqual(new Set([2, 3]));
});
