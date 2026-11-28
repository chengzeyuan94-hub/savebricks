import { expect, it } from "vitest";
import targetClasses from "../../catalog/classes-23.json";
import { catalogue } from "../../models/src/lib";
import { designs, expansionDesigns, handfulDesigns } from "../../models/src/designs";
import { miniatureCandidates } from "../../models/gen/miniatures";
import { v9HandfulDesigns } from "../../models/gen/v9-miniatures";
import { checkLibraryCandidate } from "../library-checks";

const target = new Set(targetClasses.classes);
const drawings = miniatureCandidates(catalogue);

it("八款口袋图纸各 4–8 件，原库构建清单保持独立", () => {
  const pocket = drawings.filter(c => c.size === "pocket");
  expect(pocket).toHaveLength(8);
  for (const c of pocket) {
    expect(c.model.steps.flat().length).toBeGreaterThanOrEqual(4);
    expect(c.model.steps.flat().length).toBeLessThanOrEqual(8);
  }
  expect(designs.some(d => expansionDesigns.some(extra => extra.id === d.id))).toBe(false);
});

it("十个方块改写都来自旧库中含四件以上非 MVP 零件的动物或交通图纸", () => {
  const rewrites = drawings.filter(c => c.model.id.endsWith("-mvp"));
  expect(rewrites).toHaveLength(10);
  for (const c of rewrites) {
    const original = designs.find(d => d.id === c.family)!;
    expect(["动物", "交通"]).toContain(original.theme);
    expect(original.pieces.filter(p => !target.has(p.part)).length).toBeGreaterThan(3);
  }
});

it("小堆款以 9–15 件的不同积木组合搭出不同主题", () => {
  const handful = drawings.filter(c => c.size === "handful");
  expect(handful.map(c => c.model.id)).toEqual([...handfulDesigns, ...v9HandfulDesigns].map(d => d.id));
  expect(new Set(handfulDesigns.map(d => d.theme)).size).toBeGreaterThanOrEqual(4);
  const billsOfMaterials = new Set<string>();
  const pieceCounts = new Set<number>();
  for (const c of handful) {
    const pieces = c.model.steps.flat();
    expect(pieces.length).toBeGreaterThanOrEqual(9);
    expect(pieces.length).toBeLessThanOrEqual(15);
    expect(c.maxPieces).toBe(15);
    billsOfMaterials.add(pieces.map(p => p.part).sort().join(","));
    pieceCounts.add(pieces.length);
  }
  expect(billsOfMaterials.size).toBe(handful.length);
  expect(pieceCounts.size).toBeGreaterThanOrEqual(3);
});

it.each(drawings)("$model.name 通过全部入库检查，使用附录 C 的零件", c => {
  expect(checkLibraryCandidate(c, catalogue).errors).toEqual([]);
  expect(c.model.steps.flat().every(p => target.has(p.part))).toBe(true);
});
