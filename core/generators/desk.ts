// Desktop objects share the dimension grid and rectangular stock of the recognition catalogue.
import { TILER_BRICKS, TILER_PLATES } from "../tiler";
import type { Catalogue, Model, Placement, Rot } from "../types";
import { compartmentModel, generateBox, type BoxCompartment } from "./box";
import type { UtilityCandidate } from "./types";

type Palette = readonly [number, number, number];
type Material = "brick" | "plate";
type Features = NonNullable<UtilityCandidate["features"]>;

// Cover each rectangle with the fewest available catalogue rectangles. Reversed cuts give
// a second bond for adjoining courses, including the rails above a cable comb's foundation.
function deskBuilder(catalogue: Catalogue) {
  const cache = new Map<string, Placement[]>();
  function panel(w: number, d: number, kind: Material): Placement[] {
    const key = `${w},${d},${kind}`;
    const existing = cache.get(key);
    if (existing) return existing;
    for (const id of (kind === "plate" ? TILER_PLATES : TILER_BRICKS)) {
      const pd = catalogue.parts.get(id);
      if (!pd) continue;
      for (const rot of [0, 90] as Rot[]) if (w === (rot ? pd.d : pd.w) && d === (rot ? pd.w : pd.d)) {
        const answer = [{ part: id, colour: 0, x: 0, z: 0, layer: 0, rot }];
        cache.set(key, answer);
        return answer;
      }
    }
    let best: Placement[] | undefined;
    for (const axis of ["x", "z"] as const) {
      const length = axis === "x" ? w : d;
      for (let cut = Math.ceil(length / 2); cut < length; cut++) {
        const left = panel(axis === "x" ? cut : w, axis === "z" ? cut : d, kind);
        const right = panel(axis === "x" ? w - cut : w, axis === "z" ? d - cut : d, kind);
        if (!best || left.length + right.length < best.length)
          best = [...left, ...right.map(p => ({ ...p, [axis]: p[axis] + cut }))];
      }
    }
    if (!best) throw new Error("缺少矩形积木，无法铺满该区域");
    cache.set(key, best);
    return best;
  }
  const rows = new Map<number, Placement[]>();
  return {
    rect(x: number, z: number, w: number, d: number, layer: number, kind: Material, colour: number, reverse = false) {
      const row = rows.get(layer) ?? [];
      for (const p of panel(w, d, kind)) {
        const pd = catalogue.parts.get(p.part)!;
        const pw = p.rot ? pd.d : pd.w, pdDepth = p.rot ? pd.w : pd.d;
        row.push({ ...p, x: x + (reverse ? w - pw - p.x : p.x), z: z + (reverse ? d - pdDepth - p.z : p.z),
          layer, colour, region: "colour-" + colour });
      }
      rows.set(layer, row);
    },
    model(id: string, name: string): Model {
      const steps: Placement[][] = [];
      for (const layer of [...rows.keys()].sort((a, b) => a - b)) {
        const row = rows.get(layer)!;
        for (let i = 0; i < row.length; i += 4) steps.push(row.slice(i, i + 4));
      }
      const n = steps.flat().length;
      return { id, name, theme: "桌面小物", difficulty: n <= 12 ? 1 : n <= 22 ? 2 : 3, steps };
    },
  };
}

function candidate(model: Model, style: string, width: number, depth: number, label: string, features: Features): UtilityCandidate {
  return { category: "desk", size: `${width}x${depth}`, family: "desk-" + style, series: "B",
    model: { ...model, theme: "桌面小物" }, style, variant: "standard", variantLabel: label, width, depth, maxPieces: 60, features };
}

function phone(catalogue: Catalogue, w: number, d: number, risers: number[], palette: Palette, name: string) {
  const b = deskBuilder(catalogue), [base, back, lip] = palette;
  // Full-depth plates on the table, crossed by the full-width front stop.
  for (let x = 0; x < w;) {
    const strip = d <= 6 && w - x >= 4 ? 4 : 2;
    b.rect(x, 0, strip, d, 0, "plate", base); x += strip;
  }
  b.rect(0, 0, w, 1, 1, "brick", lip);
  for (const [i, z] of risers.entries()) {
    if (i === 0 && w === 6 && d - z >= 3) {
      // The continuous next step ties a bank of common 2×3 bricks across their seams.
      for (let x = 0; x < w; x += 2) b.rect(x, z, 2, 3, 1, "brick", back);
      if (d > z + 3) b.rect(0, z + 3, w, d - z - 3, 1, "brick", back);
    } else {
      b.rect(0, z, w, d - z, 1 + 3 * i, "brick", i === risers.length - 1 ? lip : back, i % 2 === 1);
    }
  }
  return candidate(b.model(`desk-phone-${w}x${d}-${risers.length}`, name), "phone", w, d, `${w}×${d} · ${risers.length} 级靠背`,
    { frontStopHeightPlates: 3, backrestSteps: risers.length, riserPositionsStuds: risers, stability: "待验证" });
}

function cable(catalogue: Catalogue, slots: number, depth: number, palette: Palette, name: string) {
  // The deeper combs put thicker end stops at both ends of the row.
  const endWidth = depth === 3 ? 2 : 1;
  const width = 2 * slots + 1 + 2 * (endWidth - 1), b = deskBuilder(catalogue), [floor, posts, trim] = palette;
  const footprintDepth = slots === 5 ? depth + 1 : depth;
  b.rect(0, 0, width, footprintDepth, 0, "plate", floor);
  // Offset the upper plate seams even when a shorter odd-width strip requires two plates.
  for (let z = 0; z < depth; z++) {
    if (slots === 5) {
      b.rect(0, z, 8, 1, 1, "plate", trim);
      b.rect(8, z, width - 8, 1, 1, "plate", trim);
    } else b.rect(0, z, width, 1, 1, "plate", trim, true);
  }
  let x = 0;
  for (let i = 0; i <= slots; i++) {
    const postWidth = i === 0 || i === slots ? endWidth : 1;
    b.rect(x, 0, postWidth, depth, 2, "brick", posts);
    if (slots > 2) b.rect(x, 0, postWidth, depth, 5, "plate", i % 2 ? floor : trim);
    x += postWidth + 1;
  }
  return candidate(b.model(`desk-cable-${slots}-slots`, name), "cable", width, footprintDepth, `${slots} 个线槽 · 深 ${depth} 凸点`,
    { slots, gapStuds: 1, gapCm: 0.8, cableGrip: "待验证" });
}

function penRest(catalogue: Catalogue, width: number, depth: number, posts: number[], palette: Palette, name: string) {
  const b = deskBuilder(catalogue), [runners, seat, pegs] = palette;
  // Two longitudinal runners and two crossbars leave the centre open under the pencils.
  for (const x of [0, width - 1]) b.rect(x, 0, 1, depth, 0, "plate", runners);
  for (const z of [0, depth - 2]) {
    b.rect(0, z, width, 2, 1, "plate", seat);
    for (const x of posts) b.rect(x, z, 1, 2, 2, "brick", pegs);
  }
  return candidate(b.model(`desk-pen-rest-${width}x${depth}`, name), "pen-rest", width, depth,
    `${posts.length - 1} 支笔 · 支点间距 ${depth - 2} 凸点`,
    { slots: posts.length - 1, slotWidthsStuds: posts.slice(1).map((x, i) => x - posts[i] - 1), contactRows: [0, depth - 2] });
}

function cupRow(widths: number[], heights: number[], depth: number): BoxCompartment[] {
  let x = 1;
  return widths.map((w, i) => {
    const c = { x, z: 1, width: w, depth: depth - 2, layers: heights[i] };
    x += w + 1;
    return c;
  });
}

function pots(catalogue: Catalogue, cups: BoxCompartment[], palette: Palette, rims: number[], name: string) {
  const width = 1 + Math.max(...cups.map(c => c.x + c.width));
  const depth = 1 + Math.max(...cups.map(c => c.z + c.depth));
  const heights = cups.map(c => c.layers);
  const model = compartmentModel(catalogue, width, depth, cups, [...palette],
    `desk-pen-cups-${width}x${depth}-${heights.join("-")}`, name, false, rims);
  return candidate(model, "pen-cups", width, depth, `${heights.length} 格 · ${heights.join("/")} 层`,
    { cupCount: cups.length, cupX: cups.map(c => c.x), cupZ: cups.map(c => c.z),
      cupWidthsStuds: cups.map(c => c.width), cupDepthsStuds: cups.map(c => c.depth), cupHeightsBricks: heights });
}

export function deskCandidates(catalogue: Catalogue): UtilityCandidate[] {
  const out = [
    phone(catalogue, 4, 6, [3, 4, 5], [19, 70, 14], "蜂蜜小支架"),
    phone(catalogue, 8, 6, [2, 4], [73, 1, 322], "宽屏海浪架"),
    phone(catalogue, 6, 8, [3, 5, 7], [27, 2, 19], "青草大台阶架"),
    phone(catalogue, 6, 6, [2, 3, 4, 5], [29, 320, 15], "莓果高背架"),
    cable(catalogue, 2, 2, [322, 1, 15], "双槽小线梳"),
    cable(catalogue, 3, 3, [14, 19, 70], "饼干三槽线夹"),
    cable(catalogue, 4, 2, [29, 320, 15], "莓果四槽线梳"),
    cable(catalogue, 5, 3, [27, 2, 14], "小草长线排"),
    penRest(catalogue, 4, 6, [0, 3], [1, 322, 15], "单笔小桥"),
    penRest(catalogue, 6, 8, [0, 2, 5], [19, 70, 25], "双笔长桥"),
    penRest(catalogue, 8, 6, [0, 2, 5, 7], [320, 29, 15], "三笔小栅栏"),
    pots(catalogue, cupRow([2, 2], [3, 5], 4), [322, 1, 14], [15, 14], "蓝色双塔笔筒"),
    pots(catalogue, cupRow([2, 2, 2], [2, 4, 6], 6), [19, 70, 25], [14, 25, 15], "三阶彩笔塔"),
    pots(catalogue, [{ x: 1, z: 1, width: 2, depth: 3, layers: 3 },
      { x: 4, z: 1, width: 3, depth: 3, layers: 4 }, { x: 1, z: 5, width: 6, depth: 2, layers: 6 }],
      [73, 1, 322], [322, 15, 15], "雪峰三连笔筒"),
  ];
  for (const [w, d, material, colours, name] of [[4, 6, "plate", [322, 15, 73], "海风零钱盘"],
    [6, 6, "brick", [19, 70, 25], "饼干钥匙盘"], [5, 6, "plate", [29, 15, 320], "草莓夹子盘"],
    [6, 8, "brick", [27, 2, 14], "绿芽桌面盘"]] as const) {
    const b = generateBox({ size: "small", width: w, depth: d, layers: 1, wallThickness: 1,
      style: material === "plate" ? "stripe" : "bond", colours,
      allowStackedPlates: material === "plate", maxPieces: 30 }, catalogue);
    out.push(candidate({ ...b.model, id: `desk-tray-${w}x${d}`, name }, "tray", w, d,
      `${w}×${d} · 一砖高`, { wallHeightPlates: 3, plateWall: material === "plate" }));
  }
  return out;
}
