import { describe, expect, it } from "vitest";
import { makeStock, stockTotal } from "./assign";
import type { ColourPolicy } from "./colour-policy";
import { compilePrd5, matchPrd5, prd5PlacementColour } from "./prd5-match";
import type { InventoryItem, Placement } from "./types";

type Spec = [part: string, designColour: number, group: string, important?: boolean];
function drawing(spec: Spec[]) {
  const steps: Placement[][] = [spec.map(([part, colour], x) => ({ part, colour, rot: 0, x, z: 0, layer: 0 }))];
  const policy: ColourPolicy = {
    regions: Object.fromEntries(spec.map(([, , key, important]) => [key, { colourImportant: !!important }])),
    placementRegions: [spec.map(([, , key]) => key)],
  };
  return compilePrd5({ steps }, policy);
}

function solve(spec: Spec[], items: [string, number, number][]) {
  const stock = makeStock(items.map(([part, colour, count]) => ({ part, colour, count })));
  const before = stockTotal(stock);
  const result = matchPrd5(drawing(spec), stock);
  expect(stockTotal(stock)).toBe(before);
  return result;
}

describe("PRD5 全组同色最小缺件", () => {
  it("同区域跨两种模具，保留真实色号，不能把两种目录外颜色混用", () => {
    const pieces: Spec[] = [["a", 4, "wall"], ["b", 15, "wall"]];
    const r = solve(pieces, [["a", 191, 1], ["b", 212, 1]]);
    expect(r.missingCount).toBe(1);
    expect(r.groupColours.wall).toBe(191);
    expect(r.missing).toEqual([{ part: "b", colour: 191, count: 1 }]);
    expect(solve(pieces, [["a", 212, 1], ["b", 212, 1]]).missingCount).toBe(0);
  });

  it("先预留关键红色。同色组用外色不影响关键件缺色统计", () => {
    const pieces: Spec[] = [["a", 4, "body"], ["a", 4, "face", true], ["a", 4, "face", true], ["b", 15, "body"]];
    const r = solve(pieces, [["a", 4, 1], ["a", 191, 1], ["b", 191, 1]]);
    expect(r.missingCount).toBe(1);
    expect(r.fixedMissing).toEqual([{ part: "a", colour: 4, count: 1 }]);
    expect(r.groupColours.body).toBe(191);
    expect(r.missing).toEqual(r.fixedMissing);
  });

  it("原生多色整组可以逐件保留原样，也可统一替色；不得混用两条规则", () => {
    const pieces: Spec[] = [["a", 1, "wall"], ["b", 4, "wall"], ["a", 191, "wall"]];
    const unchanged = solve(pieces, [["a", 1, 1], ["b", 4, 1], ["a", 191, 1]]);
    expect(unchanged.missingCount).toBe(0);
    expect(unchanged.retainedDesignGroups).toEqual(["wall"]);
    expect(unchanged.groupColours).toEqual({});
    const recoloured = solve(pieces, [["a", 212, 2], ["b", 212, 1]]);
    expect(recoloured.missingCount).toBe(0);
    expect(recoloured.groupColours).toEqual({ wall: 212 });
    expect(recoloured.retainedDesignGroups).toEqual([]);
    const hybrid = solve(pieces, [["a", 1, 1], ["b", 4, 1], ["a", 212, 1]]);
    expect(hybrid.missing).toEqual([{ part: "a", colour: 191, count: 1 }]);
    expect(hybrid.retainedDesignGroups).toEqual(["wall"]);
    expect(prd5PlacementColour({ colour: 4 }, "wall", unchanged)).toBe(4);
    expect(prd5PlacementColour({ colour: 4 }, "wall", recoloured)).toBe(212);
    expect(prd5PlacementColour({ colour: 0 }, "eye", recoloured)).toBe(0);
    expect(prd5PlacementColour({ colour: "any" }, "unassigned", unchanged)).toBe(71);
  });

  it("让两个组一起分配库存，避免较大组贪心抢光另一组所需颜色", () => {
    const pieces: Spec[] = [
      ["a", 4, "front"], ["a", 4, "front"], ["b", 4, "front"],
      ["a", 4, "back"], ["c", 4, "back"],
    ];
    const r = solve(pieces, [["a", 4, 2], ["b", 4, 1], ["c", 4, 1], ["a", 1, 2], ["b", 1, 1]]);
    expect(r.missingCount).toBe(0);
    expect(r.groupColours).toEqual({ front: 1, back: 4 });
  });

  it("空库存按设计色报告具体补件，单件组也可自由分配", () => {
    const pieces: Spec[] = [["a", 15, "one"], ["a", 4, "two"], ["b", 1, "eye", true]];
    expect(solve(pieces, []).missing).toEqual([
      { part: "a", colour: 4, count: 1 }, { part: "a", colour: 15, count: 1 }, { part: "b", colour: 1, count: 1 },
    ]);
    const r = solve(pieces, [["a", 212, 1], ["a", 191, 1], ["b", 1, 1]]);
    expect(r.missingCount).toBe(0);
    expect(new Set(Object.values(r.groupColours))).toEqual(new Set([191, 212]));
  });

  it("拒绝没有覆盖全部放置的注释和未指定的重要颜色", () => {
    const p: Placement = { part: "a", colour: "any", rot: 0, x: 0, z: 0, layer: 0 };
    expect(() => compilePrd5({ steps: [[p]] }, { placementRegions: [[]], regions: {} })).toThrow();
    expect(() => compilePrd5({ steps: [[p]] }, { placementRegions: [["eye"]], regions: { eye: { colourImportant: true } } })).toThrow();
  });

  it("小模型穷举所有联合色方案，与最优值和返回的具体缺件清单一致", () => {
    let seed = 179;
    const random = (max: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return Math.floor(seed / 4294967296 * max);
    };
    const colours = [1, 4, 191];
    const parts = ["a", "b", "c"];
    for (let run = 0; run < 100; run++) {
      const spec: Spec[] = Array.from({ length: 5 + random(9) }, () =>
        [parts[random(3)], colours[random(3)], "g" + random(4)]);
      spec.push([parts[random(3)], 1, "face", true]);
      const inventory: InventoryItem[] = parts.flatMap(part => colours.map(colour => ({ part, colour, count: random(4) })));
      const stock = makeStock(inventory);
      const groups = [...new Set(spec.filter(p => !p[3]).map(p => p[2]))];
      const chosen: Record<string, number | "design"> = {};
      function shortages(assignment: Record<string, number | "design">) {
        const demand = new Map<string, number>();
        for (const [p, design, group, important] of spec) {
          const key = p + "/" + (important || assignment[group] === "design" ? design : assignment[group]);
          demand.set(key, (demand.get(key) ?? 0) + 1);
        }
        for (const item of inventory) {
          const key = item.part + "/" + item.colour;
          if (demand.has(key)) demand.set(key, Math.max(0, demand.get(key)! - item.count));
        }
        return new Map([...demand].filter(([, n]) => n));
      }
      function enumerate(i: number): number {
        if (i === groups.length) return [...shortages(chosen).values()].reduce((a, b) => a + b, 0);
        return Math.min(...([...colours, "design"] as const).map(c => { chosen[groups[i]] = c; return enumerate(i + 1); }));
      }
      const result = matchPrd5(drawing(spec), stock);
      expect(result.missingCount).toBe(enumerate(0));
      const assignment: Record<string, number | "design"> = { ...result.groupColours };
      for (const group of result.retainedDesignGroups) assignment[group] = "design";
      expect(new Map(result.missing.map(p => [p.part + "/" + p.colour, p.count]))).toEqual(shortages(assignment));
    }
  });
});
