import { describe, expect, it } from "vitest";
import { put, realCatalogue } from "../__fixtures__/catalogues";
import { checkModel } from "../checker";
import { checkLibraryCandidate } from "../library-checks";
import type { Placement } from "../types";
import type { BaseCandidate, BoxCandidate, LibraryCandidate } from "./types";

const cat = realCatalogue()!;
const brick = (id: string, x: number, z: number, layer: number, long: "x" | "z" = "x") => put(cat, id, x, z, layer, long);
const errors = (c: LibraryCandidate) => checkLibraryCandidate(c, cat).errors.map(e => e.code);

function box(): BoxCandidate {
  const floor = [0, 2, 4].map(z => brick("3795", 0, z, 0));
  const lower = [brick("3009", 0, 0, 1), brick("3009", 0, 5, 1), brick("3010", 0, 1, 1, "z"), brick("3010", 5, 1, 1, "z")];
  const upper = [brick("3009", 0, 0, 4, "z"), brick("3009", 5, 0, 4, "z"), brick("3010", 1, 0, 4), brick("3010", 1, 5, 4)];
  return {
    category: "box", size: "small", style: "solid", variant: "fixture", maxPieces: 30, width: 6, depth: 6,
    layers: 2, wallThickness: 1, cavityCm: { width: 3.2, depth: 3.2, height: 1.92 },
    model: { id: "test-box", name: "盒子", steps: [floor, lower, upper] },
  };
}

function base(): BaseCandidate {
  return {
    category: "base", size: "A", style: "frame", variant: "fixture", maxPieces: 20, width: 4, depth: 4,
    figures: 1, wallDepth: 1, loadVerification: "待验证",
    magnet: { face: "maxZ", x: 0, layer: 1, widthStuds: 3, heightPlates: 5, suggestion: "待验证", verification: "待验证" },
    model: { id: "test-base", name: "底座", steps: [[brick("3031", 0, 0, 0)], [brick("3010", 0, 3, 1)], [brick("3010", 0, 3, 4)]] },
  };
}

describe("图纸库共用检查", () => {
  it("保留原有检查诊断和定位", () => {
    const c = box();
    c.model.steps[1][0].colour = -123;
    expect(checkLibraryCandidate(c, cat).errors).toContainEqual(expect.objectContaining({ code: "unknown_colour", placements: [[1, 0]] }));
  });
  it("按配置检查件数，底座另有 20 件硬上限", () => {
    const b = box(); b.maxPieces = 10;
    expect(errors(b)).toContain("piece_limit");
    const c = base(); c.maxPieces = 30;
    for (let i = 0; i < 18; i++) c.model.steps.push([brick("3010", 0, 3, 7 + i * 3)]);
    expect(errors(c)).toContain("piece_limit");
  });
  it.each(["2420", "2357", "59900", "3062", "6091"])("拒绝目录内但不属于允许范围的零件 %s", id => {
    const c = base();
    c.model.steps.push([brick(id, 0, 3, 7)]);
    expect(errors(c)).toContain("library_part");
  });
  it("接受三件点缀，按实例而非模具数限制第四件", () => {
    const c = base();
    c.model.steps.push([brick("6141", 0, 3, 7), brick("98138", 1, 3, 7), brick("54200", 2, 3, 7)]);
    expect(errors(c)).toEqual([]);
    c.model.steps.at(-1)!.push(brick("6141", 3, 3, 7));
    expect(errors(c)).toEqual(["accent_limit"]);
  });
});

describe("收纳盒实体几何", () => {
  it("四面围壁、满底和一个开放内腔", () => expect(errors(box())).toEqual([]));
  it("拒绝漏底", () => {
    const c = box(); c.model.steps[0].splice(1, 1);
    expect(errors(c)).toContain("box_floor");
  });
  it("整箱虽最终连通，第一层墙仍必须跨接底板", () => {
    const c = box();
    const sides = [0, 5].flatMap(x => [brick("3005", x, 1, 1), brick("3004", x, 2, 1, "z"), brick("3005", x, 4, 1)]);
    const walls = [...c.model.steps[1].slice(0, 2), ...sides];
    c.model.steps.splice(1, 1, walls.slice(0, 4), walls.slice(4));
    expect(checkModel(c.model, cat).ok).toBe(true);
    expect(errors(c)).toContain("floor_seams");
  });
  it("顶部凹口可以朝前，声明凹口不能遮掩另一面墙上的孔", () => {
    const c = box();
    c.notch = { x: 2, width: 2, bottomLayer: 4 };
    const top = c.model.steps[2];
    top.splice(2, 1, brick("3005", 1, 0, 4), brick("3005", 4, 0, 4));
    c.model.steps = [c.model.steps[0], c.model.steps[1], top.slice(0, 4), top.slice(4)];
    expect(errors(c)).toEqual([]);
    c.model.steps.at(-1)!.pop();
    expect(errors(c)).toContain("open_wall");
  });
  it("半高隔板上方连通，顶到盒口的完整隔板会封断内腔", () => {
    const c = box();
    c.model.steps.splice(2, 0, [brick("3010", 2, 1, 1, "z")]);
    expect(errors(c)).toEqual([]);
    c.model.steps.push([brick("3010", 2, 1, 4, "z")]);
    expect(errors(c)).toEqual(["disconnected_cavity"]);
  });
  it("全填实的内腔没有可用空间", () => {
    const c = box();
    const interior = (y: number) => [brick("3001", 1, 1, y), brick("3001", 1, 3, y)];
    c.model.steps.splice(2, 0, interior(1));
    c.model.steps.push(interior(4));
    expect(errors(c)).toEqual(["empty_cavity"]);
  });
  it("只靠一颗下方凸点悬挑，即使上面连着另一件也拒绝", () => {
    const c = box();
    c.model.steps.push([brick("3623", 0, 2, 7)], [brick("3024", 2, 2, 8)]);
    expect(checkModel(c.model, cat).ok).toBe(true);
    expect(errors(c)).toEqual(["single_stud_overhang"]);
  });
});

describe("底座磁贴区与平台", () => {
  it("接受跨砖层连续背墙，3×5 板层与旋转后的 2×8 板层均足够", () => {
    const c = base();
    expect(errors(c)).toEqual([]);
    c.magnet.widthStuds = 2; c.magnet.heightPlates = 8;
    c.model.steps.push([brick("3010", 0, 3, 7)]);
    expect(errors(c)).toEqual([]);
  });
  it("竖向板层按物理长度计算", () => {
    const c = base(); c.magnet.heightPlates = 4;
    expect(errors(c)).toEqual(["magnet_surface"]);
  });
  it("有面积但中间缺格和用斜坡填的位置均不能贴磁片", () => {
    const c = base();
    const posts: Placement[] = [brick("3005", 0, 3, 4), brick("3004", 2, 3, 4)];
    c.model.steps[2] = posts;
    expect(errors(c)).toEqual(["magnet_surface"]);
    posts.push(brick("54200", 1, 3, 4));
    expect(errors(c)).toEqual(["magnet_surface"]);
  });
  it("标注的区域必须实存，即使墙其余位置足够大", () => {
    const c = base(); c.magnet.x = 2;
    expect(errors(c)).toEqual(["magnet_surface"]);
  });
  it("背墙后的凸出物会顶住冰箱", () => {
    const c = base();
    c.model.steps.push([brick("3022", 0, 3, 7)]);
    expect(errors(c)).toContain("magnet_surface");
  });
  it("悬在底板上方的前伸平台也按实体范围检查", () => {
    const c = base();
    c.model.steps[1].push(brick("3020", 0, -2, 1, "z"));
    expect(checkModel(c.model, cat).ok).toBe(true);
    expect(errors(c)).toContain("platform_projection");
  });
  it("底平台外沿宽度和原点须与实体相符", () => {
    const c = base(); c.width = 5;
    expect(errors(c)).toContain("platform_bounds");
    c.width = 4;
    for (const piece of c.model.steps.flat()) piece.x += 1;
    expect(errors(c)).toContain("platform_bounds");
  });
  it("人数须有实际可站的连续平台，对有遮挡的凸点不计宽度", () => {
    const c = base(); c.size = "B"; c.figures = 2;
    expect(errors(c)).toContain("figure_space");
    c.size = "A"; c.figures = 1;
    c.model.steps[1].push(brick("3623", 1, 0, 1, "z"));
    expect(checkModel(c.model, cat).ok).toBe(true);
    expect(errors(c)).toContain("figure_space");
  });
  it("盲盒标注的是围边内净空，缺围边和尺寸误报都须拒绝", () => {
    const c = base();
    c.width = 6;
    c.model.steps = [
      [brick("3032", 0, 0, 0)],
      [brick("3009", 0, 3, 1), brick("3623", 0, 0, 1, "z"), brick("3623", 5, 0, 1, "z"), brick("3710", 1, 0, 1)],
      [brick("3009", 0, 3, 4)],
    ];
    c.figureFootprintCm = { width: 3.2, depth: 1.6 };
    expect(errors(c)).toEqual([]);
    c.figureFootprintCm.width = 4.8;
    expect(errors(c)).toEqual(["figure_footprint"]);
    c.figureFootprintCm.width = 3.2;
    c.model.steps[1].pop();
    expect(errors(c)).toEqual(["figure_footprint"]);
  });
  it("平台伸出五格时拒绝，虚报厚墙也不能通过", () => {
    const c = base();
    c.depth = 6;
    c.model.steps = [[brick("3032", 0, 0, 0, "z")], [brick("3010", 0, 5, 1)], [brick("3010", 0, 5, 4)]];
    expect(errors(c)).toEqual(["platform_projection"]);
    c.wallDepth = 2;
    expect(errors(c)).toEqual(["platform_projection"]);
  });
});
