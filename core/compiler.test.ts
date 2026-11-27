import { describe, expect, it } from "vitest";
import { compileToLDraw, fmt } from "./compiler";
import { ldrawTransform, mulMat, rotateCell, ROTS, toWorld, worldShape } from "./geometry";
import { catalogues } from "./__fixtures__/catalogues";
import type { Model, Placement, Rot } from "./types";

const at = (part: string, rot: Rot, x = 1, z = 2, layer = 3): Placement => ({ part, colour: 4, x, z, layer, rot });

describe("number formatting", () => {
  it("drops trailing zeros and negative zero", () => {
    expect(fmt(-0)).toBe("0");
    expect(fmt(10.5)).toBe("10.5");
    expect(fmt(1e-9)).toBe("0");
    expect(fmt(-1e-9)).toBe("0");
    expect(fmt(-24)).toBe("-24");
    expect(fmt(0.123456)).toBe("0.1235");
  });
});

describe("rotation table (spec)", () => {
  it("maps local cells of a 4x2 footprint", () => {
    expect(rotateCell(0, 0, 4, 2, 0)).toEqual([0, 0]);
    expect(rotateCell(3, 0, 4, 2, 90)).toEqual([1, 3]);
    expect(rotateCell(3, 0, 4, 2, 180)).toEqual([0, 1]);
    expect(rotateCell(3, 0, 4, 2, 270)).toEqual([0, 0]);
    expect(rotateCell(0, 0, 4, 2, 270)).toEqual([0, 3]);
  });
});

describe.each(catalogues())("compiler (%s catalogue)", (_n, cat) => {
  // 3001 2x4 brick: bbox (-40, -20, top 0), w 4, d 2, h 3 in both catalogues.
  const brick = cat.parts.get("3001")!;
  it("2x4 brick positions and matrices for rot 0/90/180/270", () => {
    expect([brick.w, brick.d, brick.h]).toEqual([4, 2, 3]);
    const exp: Record<Rot, { pos: number[]; m: number[] }> = {
      0: { pos: [60, -48, 60], m: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
      90: { pos: [40, -48, 80], m: [0, 0, -1, 0, 1, 0, 1, 0, 0] },
      180: { pos: [60, -48, 60], m: [-1, 0, 0, 0, 1, 0, 0, 0, -1] },
      270: { pos: [40, -48, 80], m: [0, 0, 1, 0, 1, 0, -1, 0, 0] },
    };
    for (const r of ROTS) {
      const t = ldrawTransform(brick, at("3001", r));
      expect(t.pos.map((v) => v + 0)).toEqual(exp[r].pos);
      expect([...t.matrix]).toEqual(exp[r].m);
    }
  });

  // 3040 1x2 slope: bbox (-10, -30, top 0), w 1, d 2, h 3, one stud at the high end.
  const slope = cat.parts.get("3040")!;
  it("1x2 slope (off-centre origin) positions for rot 0/90/180/270", () => {
    expect([slope.w, slope.d, slope.h, slope.bbox.minX, slope.bbox.minZ, slope.bbox.topY]).toEqual([1, 2, 3, -10, -30, 0]);
    const exp: Record<Rot, number[]> = { 0: [30, -48, 70], 90: [30, -48, 50], 180: [30, -48, 50], 270: [50, -48, 50] };
    for (const r of ROTS) expect(ldrawTransform(slope, at("3040", r)).pos.map((v) => v + 0)).toEqual(exp[r]);
  });

  it("every local cell centre lands in the world cell given by the rotation table (all parts, all rots)", () => {
    for (const part of cat.partList) {
      for (const r of ROTS) {
        const p = at(part.id, r, 3, -2, 4);
        const ws = worldShape(part, p);
        part.cells.forEach(([i, j], n) => {
          const local: [number, number, number] = [part.bbox.minX + 20 * i + 10, part.bbox.topY + 8 * part.h, part.bbox.minZ + 20 * j + 10];
          const w = toWorld(part, p, local);
          expect([Math.floor(w[0] / 20), Math.floor(w[2] / 20)]).toEqual(ws.occupied[n]);
          // body bottom at the placement layer
          expect(w[1] + 0).toBe(-8 * p.layer);
        });
      }
    }
  });

  it("matrices are proper rotations (det +1, orthonormal)", () => {
    for (const r of ROTS) {
      const m = ldrawTransform(brick, at("3001", r)).matrix;
      const ex = mulMat(m, [1, 0, 0]);
      const ey = mulMat(m, [0, 1, 0]);
      const ez = mulMat(m, [0, 0, 1]);
      const cross = [ex[1] * ey[2] - ex[2] * ey[1], ex[2] * ey[0] - ex[0] * ey[2], ex[0] * ey[1] - ex[1] * ey[0]];
      expect(cross.map((v) => v + 0)).toEqual(ez.map((v) => v + 0));
      expect(ey).toEqual([0, 1, 0]);
    }
  });

  it("layer → Y: brick at layer 0 has origin Y -24, plate at layer 5 has origin Y -48", () => {
    expect(ldrawTransform(brick, at("3001", 0, 0, 0, 0)).pos[1]).toBe(-24);
    const plate = cat.parts.get("3024")!;
    expect(ldrawTransform(plate, at("3024", 0, 0, 0, 5)).pos[1]).toBe(-48);
  });

  it("writes MPD header, type-1 lines and a STEP after each step", () => {
    const model: Model = {
      id: "demo",
      name: "示例",
      steps: [
        [at("3001", 0, 0, 0, 0), { ...at("3003", 90, 0, 0, 3), colour: "any" }],
        [{ ...at("3040", 270, 1, 0, 6), colour: 14 }],
      ],
    };
    const txt = compileToLDraw(model, cat);
    const lines = txt.trimEnd().split("\n");
    expect(lines.slice(0, 4)).toEqual(["0 FILE demo.ldr", "0 示例", "0 Name: demo.ldr", "0 Author: 拼啥 model library"]);
    expect(lines[4]).toBe(`1 4 40 -24 20 1 0 0 0 1 0 0 0 1 ${brick.ldraw}`);
    expect(lines[5].startsWith("1 71 ")).toBe(true);
    expect(lines[6]).toBe("0 STEP");
    expect(lines[7].startsWith("1 14 ")).toBe(true);
    expect(lines[7].endsWith(` 0 0 1 0 1 0 -1 0 0 ${slope.ldraw}`)).toBe(true);
    expect(lines[8]).toBe("0 STEP");
    expect(lines.length).toBe(9);
    expect(txt.endsWith("\n")).toBe(true);
    // colour assignment overrides designer colours
    const txt2 = compileToLDraw(model, cat, [[1, 2], [15]]);
    expect(txt2.split("\n").filter((l) => l.startsWith("1 ")).map((l) => l.split(" ")[1])).toEqual(["1", "2", "15"]);
  });
});
