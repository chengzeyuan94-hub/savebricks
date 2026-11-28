import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { makeStock } from "../assign";
import type { Model, Placement } from "../types";
import { catalogue, root } from "../../models/src/lib";
import { matchLibrary } from "../matcher";
import { compilePrd5, matchPrd5 } from "../prd5-match";
import { homePiles } from "../../models/gen/home-piles";
import { recognitionFor } from "../../models/gen/recognition";
import { currentLibrary, exactShortage, rankOptions, sensitivity, strictRequirements } from "../../models/gen/pile-report";
import { buckets, scenarioPiles, seed, thin } from "../../models/gen/pile-scenarios";
import { simulate } from "../../models/gen/simulate-piles";

it("逐个保留实物件，同堆在 50% 下的零件始终是 70% 的子集", () => {
  const values = [0.2, 0.6, 0.8, 0.49, 0.7, 0.5];
  const all = [{ part: "3020", colour: 4, count: 6 }];
  const kept = thin(all, () => values.shift()!);
  expect(kept[1]).toEqual(all);
  expect(kept[0.7][0].count).toBe(4);
  expect(kept[0.5][0].count).toBe(2);
  expect(values).toEqual([]);
});

it("套装残余来自 2–4 张不同原型的实际 BOM，件型和颜色均无放回", () => {
  const dir = path.join(root, "models/fixed");
  const sources = new Map<string, Placement[]>();
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith(".json"))) {
    const model: Model = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
    sources.set(model.id, model.steps.flat());
  }
  const originalIds: string[] = JSON.parse(fs.readFileSync(path.join(root, "evidence/gen/v6/v4-model-demands.json"), "utf8")).prototypeIds;
  expect(new Set(originalIds).size).toBe(56);
  const sets = scenarioPiles("sets");
  expect(sets.map(p => p.n)).toEqual(scenarioPiles("independent").map(p => p.n));
  expect(sets).toEqual(scenarioPiles("sets"));
  for (const [lo, hi] of buckets) expect(sets.filter(p => p.n >= lo && p.n <= hi)).toHaveLength(100);
  for (const pile of sets) {
    expect(new Set(pile.sourceIds).size).toBe(pile.sourceIds.length);
    expect(pile.sourceIds.length).toBeGreaterThanOrEqual(2);
    expect(pile.sourceIds.length).toBeLessThanOrEqual(4);
    expect(pile.sourceIds.every(id => originalIds.includes(id))).toBe(true);
    const pool = pile.sourceIds.flatMap(id => sources.get(id)!);
    const stock = pile.inventories[1];
    expect(stock.reduce((sum, p) => sum + p.count, 0)).toBe(pile.n);
    for (const p of stock) expect(p.count).toBeLessThanOrEqual(pool.filter(s => s.part === p.part && s.colour === p.colour).length);
  }
  expect(scenarioPiles("sets", 43)[0]).not.toEqual(sets[0]);
});

it("严格色为图案和命名部位预留指定颜色，允许明确声明可换色的件混用余量", () => {
  const piece = (colour: Placement["colour"], region?: string): Placement =>
    ({ part: "3020", colour, region, x: 0, z: 0, layer: 0, rot: 0 });
  const m: Model = { id: "test", name: "测试",
    steps: [[piece(4, "recolour"), piece(4, "backing"), piece("any"), piece(4, "eye"), piece(4, "picture")]] };
  const stock = makeStock([{ part: "3020", colour: 4, count: 1 }, { part: "3020", colour: 1, count: 4 }]);
  expect(exactShortage(strictRequirements(m), stock)).toBe(1);
  expect(exactShortage(strictRequirements(m, "v4-picture"), stock)).toBe(0);
  expect(exactShortage(strictRequirements(m), makeStock([]))).toBe(5);
});

it("最佳图纸先按缺件数，再按可完成件数，保留最近的 9 件以上升级", () => {
  const options = [
    { id: "tiny", pieces: 6, missing: 0 }, { id: "large", pieces: 22, missing: 3 },
    { id: "b", pieces: 14, missing: 2 }, { id: "a", pieces: 14, missing: 2 }, { id: "mid", pieces: 11, missing: 2 },
  ];
  expect(rankOptions(options)).toEqual({ best: options[0], larger: options[3] });
});

describe("冻结的 V4 口径", () => {
  it.each(["baseline", "infra", "A", "B", "C", "D", "E"])("%s 与已发布的原始报告逐项相同", stage => {
    const report = JSON.parse(fs.readFileSync(path.join(root, "evidence/gen/v4", "simulation-" + stage + ".json"), "utf8"));
    expect(simulate(stage)).toEqual(report);
  });
});

it("36 个单元用原始堆数作分母，两档最佳尺寸与命中数对齐", () => {
  const report = sensitivity("v6-before");
  expect(report.rows).toHaveLength(36);
  expect(report.reviewCrosscheck[0].excludingUpTo8.withinTwo).toBe(33);
  expect(report.reviewCrosscheck[0].excludingUpTo12.withinTwo).toBe(2);
  for (const row of report.rows) {
    expect(row.samples).toBe(100);
    expect(row.exactByBestSize.none + row.exact).toBe(100);
    expect(row.withinTwoByBestSize.none + row.withinTwo).toBe(100);
    for (const bins of [row.exactByBestSize, row.withinTwoByBestSize]) {
      expect(bins.upTo8 + bins["9to15"] + bins["16plus"] + bins.none).toBe(100);
    }
    const tiny = row.onlyTinyExact;
    expect(tiny.total).toBe(row.exactByBestSize.upTo8);
    expect(tiny.largerNeedsOne + tiny.largerNeedsTwo + tiny.largerNeedsThree + tiny.largerNeedsMore).toBe(tiny.total);
    expect(row.withinTwo - row.excludingUpTo8.withinTwo).toBe(row.onlyTinyWithinTwo.total);
  }
}, 15000);


it("已发布图纸排除超小款后，100 个独立实物小堆在完整与 70% 识别下达到目标", () => {
  const models = currentLibrary().models.filter(m => m.steps.flat().length > 8 && recognitionFor(m.steps) === "mvp23");
  const piles = scenarioPiles("independent").filter(p => p.n >= 15 && p.n <= 25);
  expect(piles).toHaveLength(100);
  for (const [keep, minimum] of [[1, 60], [0.7, 40]] as const) {
    const hits = piles.filter(p => matchLibrary(p.inventories[keep], models, catalogue).some(m => m.missingCount <= 2));
    expect(hits.length, `keep=${keep}`).toBeGreaterThanOrEqual(minimum);
  }
});

it("每张已发布图纸用自己的设计色全套零件都能按 PRD5 原样搭成", () => {
  const { models } = currentLibrary();
  expect(models.length).toBeGreaterThanOrEqual(180);
  for (const m of models) {
    const stock = makeStock(m.steps.flat().map(p => {
      if (p.colour === "any") throw new Error("测试所需的设计色缺失：" + m.id);
      return { part: p.part, colour: p.colour, count: 1 };
    }));
    expect(m.colourPolicy, m.id).toBeDefined();
    expect(matchPrd5(compilePrd5(m, m.colourPolicy!), stock).missingCount, m.id).toBe(0);
  }
});

it("V8 保留 v6 的 36 格数据；加入带来源的家庭样例得到 81 格，三个口径使用同一批实物", () => {
  // Test input only. No household counts or source files are written by this regression.
  const source = { source: "fixture", sha256: "fixture" };
  const home = homePiles(seed, [{ part: "3024", colour: 191, count: 2 }, { part: "3003", colour: 212, count: 3 }]);
  const report = sensitivity("v8", seed, home, source);
  const historical = JSON.parse(fs.readFileSync(path.join(root, "evidence/gen/v6/simulation-after.json"), "utf8"));
  expect(report.rows).toHaveLength(81);
  expect(report.homeSource).toEqual(source);
  expect(report.rows.filter(r => r.colour !== "prd5" && r.distribution !== "home")).toEqual(historical.rows);
  expect(report.inventoryProfiles.slice(0, 2)).toEqual(historical.inventoryProfiles);
  const family = report.inventoryProfiles.find(p => p.distribution === "home")!;
  expect(Object.keys(family.colourCounts!)).toEqual(["191", "212"]);
  expect(family.colourCounts![191] + family.colourCounts![212]).toBe(family.totalPieces);
  expect(report.reviewCrosscheck).toEqual(historical.reviewCrosscheck);
  for (let i = 0; i < report.rows.length; i += 3) {
    const [shape, strict, prd5] = report.rows.slice(i, i + 3);
    expect([shape.colour, strict.colour, prd5.colour]).toEqual(["shape", "strict", "prd5"]);
    expect(prd5.samples).toBe(100);
    for (const other of [strict, prd5]) {
      expect([other.distribution, other.keep, other.range, other.physicalPieces, other.recognizedPieces])
        .toEqual([shape.distribution, shape.keep, shape.range, shape.physicalPieces, shape.recognizedPieces]);
      expect(other.exact).toBeLessThanOrEqual(shape.exact);
      expect(other.withinTwo).toBeLessThanOrEqual(shape.withinTwo);
    }
  }
}, 30000);
