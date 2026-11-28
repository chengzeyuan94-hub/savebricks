import { describe, expect, it } from "vitest";
import { resolvePieces } from "../checker";
import { checkLibraryCandidate } from "../library-checks";
import { realCatalogue } from "../__fixtures__/catalogues";
import { generateMosaic } from "./mosaic";
import { patterns } from "../../models/gen/patterns";

const catalogue = realCatalogue()!;

describe("像素图案按色铺板", () => {
  it("图纸中有 12 个原创主题和互不相同的数字 0–9", () => {
    expect(patterns).toHaveLength(22);
    expect(new Set(patterns.map(p => p.rows.join("/"))).size).toBe(22);
    expect(patterns.filter(p => p.id.startsWith("digit-")).map(p => p.id)).toEqual(
      Array.from({ length: 10 }, (_, i) => "digit-" + i));
  });
  it.each(["heart", "star", "rainbow", "smile", "cat", "bear"])("%s 的左右两侧逐色镜像", id => {
    const pattern = patterns.find(p => p.id === id)!;
    for (const row of pattern.rows) expect(row).toBe([...row].reverse().join(""));
  });
  it("数字杯垫沿用已发布 ID，共用浅底深字，四周留白且笔画宽一凸点", () => {
    const digits = patterns.filter(p => p.id.startsWith("digit-"));
    for (const p of digits) {
      const c = generateMosaic(p, "panels", catalogue);
      expect(c.model.id).toBe("mosaic-" + p.id + "-6");
      expect([c.width, c.depth]).toEqual([6, 8]);
      expect(p.palette).toEqual({ ".": 15, N: 0 });
      expect(p.rows[0] + p.rows.at(-1)).toBe("............");
      for (const row of p.rows) expect(row.startsWith(".") && row.endsWith(".")).toBe(true);
      for (let z = 1; z < c.depth; z++) for (let x = 1; x < c.width; x++) {
        // A filled 2×2 patch is a double-thick stroke, including at a bend or junction.
        expect(p.rows[z - 1].slice(x - 1, x + 1) + p.rows[z].slice(x - 1, x + 1)).not.toBe("NNNN");
      }
    }
  });
  it.each([["rainbow", 10, "mosaic-rainbow-6"], ["star", 9, "mosaic-star-8"],
    ["cat", 9, "mosaic-cat-8"], ["bear", 10, "mosaic-bear-8"]] as const)("加宽的 %s 沿用原来的发布 ID", (id, width, publishedId) => {
    const p = patterns.find(p => p.id === id)!;
    const c = generateMosaic(p, "panels", catalogue);
    expect(c.model.id).toBe(publishedId);
    expect(c.width).toBe(width);
  });
  it.each(patterns)("$name 的两种底板都跨缝相连，顶面还原手写图案", pattern => {
    for (const layout of ["panels", "strips"] as const) {
      const c = generateMosaic(pattern, layout, catalogue);
      expect(checkLibraryCandidate(c, catalogue).errors).toEqual([]);
      expect(c.colourImportant).toBe(true);
      expect(c.model.steps[0].every(p => p.layer === 0 && p.region === "backing")).toBe(true);
      const { width, depth } = c;
      const picture = Array.from({ length: depth }, () => new Array(width));
      for (const { placement, part, shape } of resolvePieces(c.model, catalogue)) {
        expect(part.kind).toBe("plate");
        if (placement.layer === 0) continue;
        expect(placement.region).toBe("picture");
        for (const [x, z] of shape.occupied) picture[depth - 1 - z][x] = placement.colour;
      }
      const wanted = pattern.rows.map(row => [...row].map(c => pattern.palette[c]));
      expect(picture).toEqual(wanted);
      const plain = { ...pattern, palette: Object.fromEntries(Object.keys(pattern.palette).map(s => [s, 15])) };
      expect(c.anyColourPieces).toBe(generateMosaic(plain, layout, catalogue).model.steps.flat().length);
      expect(c.anyColourPieces!).toBeLessThan(c.model.steps.flat().length);
    }
  });
  it("拒绝缺格、未知颜色和无从跨缝的棋盘格", () => {
    const grid = { id: "test", name: "测试", rows: ["......"], palette: { ".": 15 } };
    expect(() => generateMosaic(grid, "panels", catalogue)).toThrow("6×6");
    expect(() => generateMosaic({ ...grid, rows: Array(6).fill(".....?") }, "strips", catalogue)).toThrow("未定义");
    const rows = Array.from({ length: 6 }, (_, i) => i % 2 ? ".X.X.X" : "X.X.X.");
    expect(() => generateMosaic({ ...grid, rows, palette: { ".": 15, X: 4 } }, "panels", catalogue)).toThrow("跨接");
  });
});
