import { describe, expect, it } from "vitest";
import { realCatalogue } from "../__fixtures__/catalogues";
import { resolvePieces } from "../checker";
import { cellLayerKey } from "../geometry";
import { checkLibraryCandidate } from "../library-checks";
import { themedFridgeBase, type FridgeStyle } from "./base";
import { displayCabinet, displayCandidates, tieredDisplay } from "./display";
import type { LibraryCandidate } from "./types";

const catalogue = realCatalogue()!;
function solidCells(candidate: LibraryCandidate) {
  const solids = new Set<string>();
  for (const { shape } of resolvePieces(candidate.model, catalogue)) {
    for (const [x, z] of shape.occupied) for (let layer = shape.layer; layer < shape.layer + shape.h; layer++) {
      solids.add(cellLayerKey(x, z, layer));
    }
  }
  return (x: number, z: number, layer: number) => solids.has(cellLayerKey(x, z, layer));
}

it("七个系列家庭的所有候选都使用23种目录件并通过结构检查", () => {
  const all = displayCandidates(catalogue);
  expect(new Set(all.map(c => c.family)).size).toBe(7);
  expect(new Set(all.map(c => c.model.id)).size).toBe(16);
  for (const c of all) {
    expect(c.series).toBe("D");
    expect(c.variantLabel).toBeTruthy();
    expect(checkLibraryCandidate(c, catalogue).errors).toEqual([]);
    if (c.category === "base") expect(c.model.steps.flat().length).toBeLessThanOrEqual(20);
    else expect(c).not.toHaveProperty("magnet");
  }
});

describe("冰箱贴的五种轮廓", () => {
  it.each(["podium", "bench", "stage", "window", "tree"] as FridgeStyle[])("%s 的两种尺寸都要贴磁并留出站位", style => {
    for (const wide of [false, true]) {
      const c = themedFridgeBase(style, wide, false);
      expect(c.magnet.verification).toEqual("待验证");
      const solid = solidCells(c);
      const front = c.depth - c.wallDepth;
      if (style === "podium") {
        const heights = [0, c.width / 3, c.width * 2 / 3].map(x => {
          let y = 1;
          while (solid(x, front, y)) y++;
          return y;
        });
        expect(heights).toEqual([8, 11, 5]);
      } else if (style === "bench") {
        expect(solid(2, 1, 1)).toBe(false); // air under the seat
        expect(solid(2, 1, 4)).toBe(true);
        expect(solid(2, 3, 11)).toBe(true); // raised backrest
      } else if (style === "stage") {
        expect(solid(2, 0, 4)).toBe(true); // entire front deck rises above the plinth
        expect(solid(0, 3, 10)).toBe(true);
        expect(solid(2, 3, 10)).toBe(false); // open between the curtains
      } else if (style === "window") {
        expect(solid(1, 3, 9)).toBe(false);
        expect(solid(1, 3, 11)).toBe(true); // window crossbar
        expect(solid(1, 2, 7)).toBe(true); // projecting sill
      } else {
        expect(solid(0, 3, 1)).toBe(false);
        expect(solid(0, 3, 13)).toBe(true); // the crown flares out beyond the trunk
      }
    }
  });
});

it.each([2, 3, 4, 5] as const)("%i 人阶梯架有对应数量的两排通高站位", figures => {
  const c = tieredDisplay(figures);
  const solid = solidCells(c);
  const capacities = c.features!.tierCapacity as number[];
  expect(capacities.reduce((a, b) => a + b)).toBe(figures);
  for (const [i, capacity] of capacities.entries()) {
    const width = capacity * 4, offset = (c.width - width) / 2, deckLayer = 1 + i * 3;
    for (let x = offset; x < offset + width; x++) for (let z = i * 2; z < i * 2 + 2; z++) {
      expect(solid(x, z, deckLayer)).toBe(true);
      expect(solid(x, z, deckLayer + 1)).toBe(false);
    }
  }
});

it.each([1, 2] as const)("双列 %i 层展示格的柜壁、净空和横隔板与标注一致", rows => {
  const c = displayCabinet(rows);
  const solid = solidCells(c);
  expect(c.features!.loadVerification).toBe("待验证");
  for (let tier = 0; tier < rows; tier++) {
    const floor = tier * 13;
    for (const left of [1, 7]) {
      for (let x = left; x < left + 4; x++) for (let z = 0; z < 5; z++) {
        expect(solid(x, z, floor)).toBe(true);
        expect(solid(x, z, floor + 13)).toBe(true);
        for (let y = 1; y < 13; y++) expect(solid(x, z, floor + y)).toBe(false);
      }
      for (let y = 1; y < 13; y++) {
        expect(solid(left - 1, 0, floor + y)).toBe(true);
        expect(solid(left + 4, 0, floor + y)).toBe(true);
        expect(solid(left, 5, floor + y)).toBe(true);
      }
    }
    const span = resolvePieces(c.model, catalogue).find(p => p.placement.region === "cross-shelf" && p.shape.layer === floor + 13);
    expect(span!.shape.occupied).toContainEqual([5, 5]);
    expect(span!.shape.occupied).toContainEqual([6, 5]);
  }
});
