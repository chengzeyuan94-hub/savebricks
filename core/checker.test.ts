import { describe, expect, it } from "vitest";
import { checkModel } from "./checker";
import { worldShape } from "./geometry";
import { catalogues, put } from "./__fixtures__/catalogues";
import type { CheckCode, Model, Placement } from "./types";

const model = (steps: Placement[][]): Model => ({ id: "t", name: "测试", steps });
const codes = (r: ReturnType<typeof checkModel>): CheckCode[] => [...new Set(r.errors.map((e) => e.code))].sort();

describe.each(catalogues())("checker (%s catalogue)", (_name, cat) => {
  it("accepts a valid model and reports stats", () => {
    const m = model([
      [put(cat, "3001", 0, 0, 0), put(cat, "3005", 4, 0, 0)],
      [put(cat, "3003", 0, 0, 3), put(cat, "3003", 2, 0, 3), put(cat, "3005", 4, 0, 3)],
      [put(cat, "3001", 1, 0, 6)],
    ]);
    const r = checkModel(m, cat);
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.stats.pieces).toBe(6);
    expect(r.stats.steps).toBe(3);
    expect(r.stats.components).toBe(1);
    // studs: 2x4→2x2 (4 + 4) + 1x1→1x1 (1) + top 2x4 on 2x2 (2), 2x2 (4), 1x1 (1)
    expect(r.stats.studConnections).toBe(16);
    expect(r.stats.heightPlates).toBe(9);
  });

  it("rule 1: unknown part", () => {
    const r = checkModel(model([[put(cat, "3001", 0, 0, 0), { part: "99999", colour: 4, x: 0, z: 0, layer: 3, rot: 0 }]]), cat);
    expect(codes(r)).toEqual(["unknown_part"]);
    expect(r.errors[0].placements).toEqual([[0, 1]]);
  });

  it("rule 1: unknown colour", () => {
    const r = checkModel(model([[put(cat, "3003", 0, 0, 0, "x", 999)]]), cat);
    expect(codes(r)).toEqual(["unknown_colour"]);
    expect(r.errors[0].placements).toEqual([[0, 0]]);
  });

  it('rule 1: "any" colour is accepted', () => {
    expect(checkModel(model([[put(cat, "3003", 0, 0, 0, "x", "any")]]), cat).ok).toBe(true);
  });

  it("rule 2: overlap (body layers intersect)", () => {
    const r = checkModel(model([[put(cat, "3003", 0, 0, 0), put(cat, "3003", 1, 1, 1)]]), cat);
    expect(codes(r)).toContain("overlap");
    const e = r.errors.find((x) => x.code === "overlap")!;
    expect(e.placements).toEqual([[0, 0], [0, 1]]);
  });

  it("rule 2: stacking exactly on top is not an overlap", () => {
    const r = checkModel(model([[put(cat, "3003", 0, 0, 0)], [put(cat, "3003", 0, 0, 3)]]), cat);
    expect(r.ok).toBe(true);
  });

  it("rule 3: disconnected", () => {
    const r = checkModel(model([[put(cat, "3001", 0, 0, 0), put(cat, "3003", 10, 10, 0)], [put(cat, "3003", 0, 0, 3)]]), cat);
    expect(codes(r)).toEqual(["disconnected"]);
    expect(r.errors[0].placements).toEqual([[0, 1]]);
    expect(r.stats.components).toBe(2);
  });

  it("rule 3: touching side by side without studs is disconnected", () => {
    const r = checkModel(model([[put(cat, "3003", 0, 0, 0), put(cat, "3003", 2, 0, 0)]]), cat);
    expect(codes(r)).toEqual(["disconnected"]);
  });

  it("rule 4: an earlier-step piece sits on a later-step piece", () => {
    // step 1 places a 2x4 in the air (step 1 is exempt from rule 6); step 2 slides a 2x2 under it
    const r = checkModel(
      model([
        [put(cat, "3001", 0, 0, 0), put(cat, "3001", 0, 0, 6)],
        [put(cat, "3003", 0, 0, 3)],
      ]),
      cat,
    );
    expect(codes(r)).toEqual(["not_bottom_up"]);
    expect(r.errors[0].placements).toEqual([[1, 0], [0, 1]]);
  });

  it("rule 4: a step starts lower than the previous step", () => {
    const good = checkModel(
      model([[put(cat, "3001", 0, 0, 0)], [put(cat, "3003", 0, 0, 3)], [put(cat, "3003", 2, 0, 3)]]),
      cat,
    );
    expect(good.ok).toBe(true);
    const bad = checkModel(
      model([
        [put(cat, "3001", 0, 0, 0), put(cat, "3003", 0, 0, 3)],
        [put(cat, "3001", 0, 0, 6)],
        [put(cat, "3003", 2, 0, 3)],
      ]),
      cat,
    );
    expect(codes(bad)).toEqual(["not_bottom_up"]);
    const lower = bad.errors.find((e) => e.message.includes("starts at layer"))!;
    expect(lower.placements).toEqual([[2, 0]]);
  });

  it("rule 5: step with more than 4 pieces, and an empty step", () => {
    const tower = [0, 3, 6, 9, 12].map((l) => put(cat, "3003", 0, 0, l));
    const r = checkModel(model([tower]), cat);
    expect(codes(r)).toEqual(["step_size"]);
    expect(r.errors[0].placements.length).toBe(5);
    const r2 = checkModel(model([[put(cat, "3003", 0, 0, 0)], []]), cat);
    expect(codes(r2)).toEqual(["step_size"]);
  });

  it("rule 6: a piece resting only on a piece of the same step", () => {
    const r = checkModel(model([[put(cat, "3003", 0, 0, 0)], [put(cat, "3003", 0, 0, 3), put(cat, "3003", 0, 0, 6)]]), cat);
    expect(codes(r)).toEqual(["floating_step_piece"]);
    expect(r.errors[0].placements).toEqual([[1, 1]]);
  });

  it("rule 6 (literal): a piece on the table after step 1 is floating", () => {
    const m = model([[put(cat, "3003", 0, 0, 0)], [put(cat, "3003", 2, 0, 0)], [put(cat, "3001", 0, 0, 3)]]);
    const r = checkModel(m, cat);
    expect(codes(r)).toEqual(["floating_step_piece"]);
    expect(r.errors[0].placements).toEqual([[1, 0]]);
    // the same base laid in step 1 is fine
    expect(checkModel(model([[put(cat, "3003", 0, 0, 0), put(cat, "3003", 2, 0, 0)], [put(cat, "3001", 0, 0, 3)]]), cat).ok).toBe(true);
    // diagnostics-only option
    expect(checkModel(m, cat, { tableSupports: true }).ok).toBe(true);
  });

  it("rule 7: a 1x2 brick held by a single stud", () => {
    const r = checkModel(model([[put(cat, "3001", 0, 0, 0)], [put(cat, "3003", 0, 0, 3), put(cat, "3004", 3, 0, 3)]]), cat);
    expect(codes(r)).toEqual(["single_stud"]);
    expect(r.errors[0].placements).toEqual([[1, 1]]);
  });

  it("rule 7: a 1x1 brick on one stud is fine", () => {
    expect(checkModel(model([[put(cat, "3005", 0, 0, 0)], [put(cat, "3005", 0, 0, 3)]]), cat).ok).toBe(true);
    // ...but the 2x4 under a lone 1x1 is itself held by one stud
    const r = checkModel(model([[put(cat, "3001", 0, 0, 0)], [put(cat, "3005", 3, 0, 3)]]), cat);
    expect(codes(r)).toEqual(["single_stud"]);
    expect(r.errors[0].placements).toEqual([[0, 0]]);
  });

  it("slope: only its top stud connects", () => {
    // 1x2 slope standing on a 2x4; a 1x1 on the slope's stud; a 1x1 beside it on the slope face is not connected
    const slope = put(cat, "3040", 0, 0, 3, "z");
    const base = checkModel(model([[put(cat, "3001", 0, 0, 0)], [slope]]), cat);
    expect(base.ok).toBe(true);
    const part = cat.parts.get("3040")!;
    // find the slope's stud cell in world coordinates
    const ws = worldShape(part, slope);
    expect(ws.top.length).toBe(1);
    const [sx, sz] = ws.top[0];
    const other = ws.occupied.find(([x, z]) => x !== sx || z !== sz)!;
    const ok = checkModel(model([[put(cat, "3001", 0, 0, 0)], [slope], [put(cat, "3005", sx, sz, 6)]]), cat);
    expect(ok.ok).toBe(true);
    const off = checkModel(model([[put(cat, "3001", 0, 0, 0)], [slope], [put(cat, "3005", other[0], other[1], 6)]]), cat);
    expect(codes(off)).toEqual(["disconnected", "floating_step_piece"]);
  });
});
