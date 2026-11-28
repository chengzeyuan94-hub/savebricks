// Rectangular trays and pencil pots. All distances here are studs or plate layers.
import { isFullRect, worldShape } from "../geometry";
import { checkLibraryCandidate } from "../library-checks";
import { TILER_BRICKS, TILER_PLATES } from "../tiler";
import type { Catalogue, PartDef, Placement, Rot } from "../types";
import type { BoxCandidate } from "./types";

export const BOX_SIZES = {
  small: { width: 6, depth: 6, heights: [2, 3], maxPieces: 30 },
  medium: { width: 6, depth: 8, heights: [4, 5], maxPieces: 45 },
  large: { width: 6, depth: 6, heights: [8, 9, 10], maxPieces: 60 },
} as const;
export const BOX_STYLES = ["solid", "stripe", "bond", "divider", "notch"] as const;
type Size = keyof typeof BOX_SIZES;
type Style = (typeof BOX_STYLES)[number];
type Axis = "x" | "z";

export interface BoxParameters {
  size: Size;
  width: number;
  depth: number;
  layers: number;
  wallThickness: 1 | 2;
  style: Style;
  colours: readonly number[];
  allowStackedPlates: boolean;
  /** Number of top brick courses to build with three plate courses each. */
  plateCourses?: number;
  maxPieces: number;
}

const designs: Record<Size, Record<Style, [string, number[]]>> = {
  small: {
    solid: ["蓝莓小物盒", [73]], stripe: ["糖果条纹盒", [29, 15, 322]],
    bond: ["饼干格子盒", [19, 70, 25]], divider: ["分格宝物盒", [322, 14, 15]],
    notch: ["月牙首饰盒", [29, 15]],
  },
  medium: {
    solid: ["晴空收纳盒", [322]], stripe: ["海浪条纹盒", [1, 322, 15]],
    bond: ["小砖墙收纳盒", [320, 19, 25]], divider: ["分格文具盒", [73, 15, 25]],
    notch: ["月牙文具盒", [27, 19]],
  },
  large: {
    solid: ["青苹果笔筒", [27]], stripe: ["彩虹条纹笔筒", [320, 25, 14, 27, 322, 73]],
    bond: ["红砖小笔筒", [320, 25, 19]], divider: ["分格彩笔筒", [1, 322, 14]],
    notch: ["月牙口笔筒", [19, 70]],
  },
};

interface Rail {
  x: number;
  z: number;
  axis: Axis;
  length: number;
  thickness: number;
  divider?: boolean;
}

function rectangle(parts: PartDef[], w: number, d: number): { part: PartDef; rot: Rot } | undefined {
  for (const part of parts) {
    if (part.w === w && part.d === d) return { part, rot: 0 };
    if (part.w === d && part.d === w) return { part, rot: 90 };
  }
}

function placement(part: PartDef, rot: Rot, x: number, z: number, layer: number, colour: number): Placement {
  return { part: part.id, rot, x, z, layer, colour, region: `colour-${colour}` };
}

// Use strips spanning the shorter side if possible. The first wall will cross every floor seam.
function makeFloor(width: number, depth: number, plates: PartDef[], colour: number) {
  const axes: Axis[] = width < depth ? ["x", "z"] : ["z", "x"];
  for (const axis of axes) {
    const length = axis === "x" ? width : depth;
    const span = axis === "x" ? depth : width;
    const floor: Placement[] = [];
    function fill(offset: number): boolean {
      if (offset === span) return true;
      if (floor.length === 4) return false;
      for (const strip of [2, 4, 1, 3]) {
        if (offset + strip > span) continue;
        const rect = axis === "x" ? rectangle(plates, length, strip) : rectangle(plates, strip, length);
        if (!rect) continue;
        floor.push(placement(rect.part, rect.rot, axis === "x" ? 0 : offset, axis === "z" ? 0 : offset, 0, colour));
        if (fill(offset + strip)) return true;
        floor.pop();
      }
      return false;
    }
    if (fill(0)) return { floor, axis };
  }
  throw new RangeError("外沿无法用最多四块长条底板铺满");
}

function slice(rail: Rail, start: number, end: number): Rail {
  return { ...rail, x: rail.x + (rail.axis === "x" ? start : 0),
    z: rail.z + (rail.axis === "z" ? start : 0), length: end - start };
}

function removeSpan(rail: Rail, at: number, width: number): Rail[] {
  const offset = at - (rail.axis === "x" ? rail.x : rail.z);
  return [slice(rail, 0, offset), slice(rail, offset + width, rail.length)].filter(r => r.length > 0);
}

// Alternate the corner owner on every course, including the thin courses of a plate-built stripe.
function wallRails(p: BoxParameters, xThrough: boolean, top: boolean, notch: BoxCandidate["notch"]): Rail[] {
  const { width: w, depth: d, wallThickness: t } = p;
  const xInset = xThrough ? 0 : t;
  const zInset = xThrough ? t : 0;
  const front: Rail = { axis: "x", x: xInset, z: 0, length: w - 2 * xInset, thickness: t };
  const left: Rail = { axis: "z", x: 0, z: zInset, length: d - 2 * zInset, thickness: t };
  const rails: Rail[] = [ ...(top && notch ? removeSpan(front, notch.x, notch.width) : [front]),
    { ...front, z: d - t }, { ...left, x: w - t } ];
  if (p.style !== "divider") return [...rails, left];

  // A finger gap at the right connects both sides. The divider rises to the rim so the
  // pockets stay visible. Every second course ties the divider into the left wall.
  const z = Math.floor((d - 1) / 2);
  const x = xThrough ? t : 0;
  rails.push(...(xThrough ? [left] : removeSpan(left, z, 1)));
  rails.push({ axis: "x", x, z, thickness: 1, length: w - t - 1 - x, divider: true });
  return rails;
}

function railColour(p: BoxParameters, rail: Rail, course: number, row: number, piece: number): number {
  let band = 0;
  if (p.style === "stripe") band = row;
  if (p.style === "bond") band = course + piece + Number(rail.axis === "z");
  if (p.style === "divider" || p.style === "notch") band = rail.divider ? 2 : Number(course === p.layers - 1);
  return p.colours[band % p.colours.length];
}

type Owners = Map<string, number>;
function owners(placements: Placement[], catalogue: Catalogue): Owners {
  const out: Owners = new Map();
  placements.forEach((piece, index) => {
    for (const cell of worldShape(catalogue.parts.get(piece.part)!, piece).occupied) out.set(cell.join(","), index);
  });
  return out;
}

// As in tiler.ts, penalise a joint directly over a joint. Here a wall is only one or two
// studs thick, so a one-dimensional shortest path finds the optimum for each straight run.
function tileRail(rail: Rail, parts: PartDef[], below: Owners, p: Pick<BoxParameters, "style" | "width" | "depth" | "wallThickness">) {
  const maxLength = p.style === "bond" ? 4 : 8;
  const best = new Array<number>(rail.length + 1).fill(Infinity);
  const next: Array<{ length: number; part: PartDef; rot: Rot }> = [];
  best[rail.length] = 0;
  for (let start = rail.length - 1; start >= 0; start--) {
    let seam = 0;
    if (start > 0) {
      // The next course will turn its corners in the opposite direction. Reserve those
      // corner joints too, even on the first row where only the floor exists below us.
      const along = start + (rail.axis === "x" ? rail.x : rail.z);
      const extent = rail.axis === "x" ? p.width : p.depth;
      if (!rail.divider && (along === p.wallThickness || along === extent - p.wallThickness)) seam++;
      for (let across = 0; across < rail.thickness; across++) {
        const x = rail.x + (rail.axis === "x" ? start : across);
        const z = rail.z + (rail.axis === "z" ? start : across);
        const left = below.get(`${x - Number(rail.axis === "x")},${z - Number(rail.axis === "z")}`);
        const right = below.get(`${x},${z}`);
        if (left !== undefined && right !== undefined && left !== right) seam++;
      }
    }
    for (let length = Math.min(rail.length - start, maxLength); length >= 1; length--) {
      const shape = rail.axis === "x" ? rectangle(parts, length, rail.thickness) : rectangle(parts, rail.thickness, length);
      const cost = 1 + seam * (rail.length + 1) + best[start + length];
      if (shape && cost < best[start]) {
        best[start] = cost;
        next[start] = { length, ...shape };
      }
    }
  }
  if (!Number.isFinite(best[0])) throw new RangeError("目录里没有能铺满这段墙的零件");
  const pieces = [];
  for (let offset = 0; offset < rail.length;) {
    const tile = next[offset];
    pieces.push({ ...tile, x: rail.x + (rail.axis === "x" ? offset : 0), z: rail.z + (rail.axis === "z" ? offset : 0) });
    offset += tile.length;
  }
  return pieces;
}

function buildBox(p: BoxParameters, catalogue: Catalogue): BoxCandidate {
  const { width, depth, layers, wallThickness, maxPieces, size, style, colours } = p;
  const plateCourses = p.plateCourses ?? Number(p.allowStackedPlates);
  if (![width, depth, layers, wallThickness, maxPieces, plateCourses].every(Number.isSafeInteger) ||
      ![1, 2].includes(wallThickness) || width <= 2 * wallThickness || depth <= 2 * wallThickness ||
      layers < 1 || maxPieces < 1 || plateCourses < 0 || plateCourses > layers ||
      (!p.allowStackedPlates && plateCourses > 0)) throw new RangeError("尺寸、墙厚、层数或件数上限无效");
  if (!colours.length || colours.some(c => !catalogue.colours.has(c))) throw new RangeError("颜色方案不在目录中");
  const innerW = width - 2 * wallThickness, innerD = depth - 2 * wallThickness;
  if (style === "divider" && (innerD < 3 || innerW < 3 || layers < 2)) throw new RangeError("隔板需要至少 3×3 凸点内腔和两层墙");
  if (style === "notch" && (innerW < 2 || layers < 2)) throw new RangeError("凹口需要两层墙及两格内宽");
  const bricks = catalogue.partList.filter(pd => TILER_BRICKS.includes(pd.id) && isFullRect(pd));
  const plates = catalogue.partList.filter(pd => TILER_PLATES.includes(pd.id) && isFullRect(pd));
  const { floor, axis } = makeFloor(width, depth, plates, colours[0]);
  const steps: Placement[][] = [floor];
  const notch = style === "notch" ? { x: Math.floor((width - 2) / 2), width: 2, bottomLayer: 1 + (layers - 1) * 3 } : undefined;
  let below = owners(floor, catalogue);
  let row = 0;
  for (let course = 0; course < layers; course++) {
    const usePlates = course >= layers - plateCourses;
    for (let sub = 0; sub < (usePlates ? 3 : 1); sub++, row++) {
      const xThrough = (axis === "z") === (row % 2 === 0);
      const rails = wallRails(p, xThrough, course === layers - 1, notch);
      const pieces = rails.flatMap(rail => tileRail(rail, usePlates ? plates : bricks, below, p)
        .map((tile, i) => placement(tile.part, tile.rot, tile.x, tile.z, 1 + course * 3 + sub, railColour(p, rail, course, row, i))));
      for (let i = 0; i < pieces.length; i += 4) steps.push(pieces.slice(i, i + 4));
      below = owners(pieces, catalogue);
    }
  }
  const count = steps.flat().length;
  const cavityCm = { width: Number((innerW * 0.8).toFixed(2)), depth: Number((innerD * 0.8).toFixed(2)),
    height: Number(((layers - Number(!!notch)) * 0.96).toFixed(2)) };
  const variant = `${width}x${depth}-h${layers}-t${wallThickness}-p${plateCourses}-c${colours.join("-")}`;
  return { category: "box", size, style, variant, width, depth, layers, wallThickness, maxPieces, cavityCm,
    ...(notch && { notch }), model: { id: `box-${size}-${style}`, name: designs[size][style][0], theme: "收纳盒",
      difficulty: count <= 12 ? 1 : count <= 22 ? 2 : 3, steps } };
}

/** Browser-safe direct generator. A build which cannot meet the caller's cap is rejected. */
export function generateBox(parameters: BoxParameters, catalogue: Catalogue): BoxCandidate {
  // Even a single piece per course plus the floor already exceeds this budget.
  if (parameters.layers >= parameters.maxPieces) throw new RangeError("件数上限无法容纳底板和每层墙");
  const candidate = buildBox(parameters, catalogue);
  const check = checkLibraryCandidate(candidate, catalogue);
  if (!check.ok) throw new RangeError(check.errors.map(error => error.message).join("；"));
  return candidate;
}

/** Keep over-budget designs in the sweep so the batch audit can report why they lost. */
export function boxCandidates(catalogue: Catalogue): BoxCandidate[] {
  const candidates: BoxCandidate[] = [];
  for (const size of Object.keys(BOX_SIZES) as Size[]) {
    const spec = BOX_SIZES[size];
    for (const style of BOX_STYLES) for (const layers of spec.heights) {
      const materials = size === "small" && style === "stripe" ? [1, layers] : [0, 1];
      for (const plateCourses of materials) {
        candidates.push(buildBox({ size, style, width: spec.width, depth: spec.depth, maxPieces: spec.maxPieces, layers,
          wallThickness: 1, colours: designs[size][style][1], allowStackedPlates: plateCourses > 0, plateCourses }, catalogue));
      }
    }
  }
  return candidates;
}

// Compartments describe the net opening, all the way from the shared plate floor to their rim.
export type BoxCompartment = NonNullable<BoxCandidate["compartments"]>[number]

function compartmentRails(width: number, depth: number, cells: BoxCompartment[], layer: number, xThrough: boolean): Rail[] {
  const wall = new Set<string>();
  for (const c of cells.filter(c => c.layers > layer)) {
    const xMax = c.x + c.width, zMax = c.z + c.depth;
    for (let x = c.x - 1; x <= xMax; x++) for (let z = c.z - 1; z <= zMax; z++)
      if (x === c.x - 1 || x === xMax || z === c.z - 1 || z === zMax) wall.add(`${x},${z}`);
  }
  const rails: Rail[] = [];
  const axes: Axis[] = xThrough ? ["x", "z"] : ["z", "x"];
  for (const [pass, axis] of axes.entries()) {
    const span = axis === "x" ? width : depth, rows = axis === "x" ? depth : width;
    for (let row = 0; row < rows; row++) {
      const key = (offset: number) => axis === "x" ? `${offset},${row}` : `${row},${offset}`;
      for (let at = 0; at < span;) {
        if (!wall.has(key(at))) { at++; continue; }
        let end = at + 1;
        while (end < span && wall.has(key(end))) end++;
        // Leave single cells on the first pass for continuous perpendicular runs.
        if (pass || end - at > 1) {
          for (let k = at; k < end; k++) wall.delete(key(k));
          rails.push({ x: axis === "x" ? at : row, z: axis === "z" ? at : row, axis, length: end - at, thickness: 1 });
        }
        at = end;
      }
    }
  }
  return rails;
}

export function compartmentModel(catalogue: Catalogue, width: number, depth: number, compartments: BoxCompartment[],
  colours: number[], id: string, name: string, alternateBond = false, rimColours?: number[]) {
  const plates = catalogue.partList.filter(pd => TILER_PLATES.includes(pd.id) && isFullRect(pd));
  const bricks = catalogue.partList.filter(pd => TILER_BRICKS.includes(pd.id) && isFullRect(pd));
  const { floor, axis } = makeFloor(width, depth, plates, colours[0]);
  const layers = Math.max(...compartments.map(c => c.layers));
  const steps: Placement[][] = [floor];
  let below = owners(floor, catalogue);
  const spec = { style: alternateBond ? "bond" : "solid", width, depth, wallThickness: 1 } as const;
  for (let i = 0; i < layers; i++) {
    const rails = compartmentRails(width, depth, compartments, i, (axis === "z") === (i % 2 === 0));
    const pieces = rails.flatMap(rail => {
      const internal = rail.axis === "x" ? rail.z > 0 && rail.z < depth - 1 : rail.x > 0 && rail.x < width - 1;
      const band = internal ? colours[2] : (i === layers - 1 || i === 0 ? colours[1] : colours[0]);
      return tileRail(rail, bricks, below, spec).map(tile => {
        const rim = rimColours && compartments.findIndex(c => {
          if (c.layers !== i + 1) return false;
          const along = rail.axis === "x" ? tile.x : tile.z, across = rail.axis === "x" ? tile.z : tile.x;
          const begin = rail.axis === "x" ? c.x : c.z, end = begin + (rail.axis === "x" ? c.width : c.depth);
          const side = rail.axis === "x" ? c.z : c.x;
          return (across === side - 1 || across === side + (rail.axis === "x" ? c.depth : c.width)) &&
            along < end && along + tile.length > begin;
        });
        const colour = rim !== undefined && rim >= 0 ? rimColours![rim] : band;
        return placement(tile.part, tile.rot, tile.x, tile.z, 1 + i * 3, colour);
      });
    });
    for (let k = 0; k < pieces.length; k += 4) steps.push(pieces.slice(k, k + 4));
    below = owners(pieces, catalogue);
  }
  const n = steps.flat().length;
  return { id, name, theme: "收纳盒", difficulty: n <= 12 ? 1 : n <= 22 ? 2 : 3, steps };
}

export function volumeTier(width: number, depth: number, layers: number): Size {
  const volume = width * depth * layers;
  for (const tier of ["small", "medium"] as const) {
    const original = BOX_SIZES[tier];
    if (volume <= original.width * original.depth * Math.max(...original.heights)) return tier;
  }
  return "large";
}

const boxForms = [
  { family: "mini", width: 4, depth: 4, rows: [[1, "solid", "薄荷纽扣碟", [27]], [2, "notch", "草莓耳钉盒", [29, 15]],
    [3, "bond", "饼干宝石盒", [19, 70, 25]]] },
  { family: "pencil-slot", width: 4, depth: 8, rows: [[1, "bond", "彩格粉笔槽", [19, 70, 25]], [2, "stripe", "蓝浪短笔槽", [322, 1, 15]],
    [4, "notch", "小月牙笔头盒", [73, 15]]] },
  { family: "long", width: 6, depth: 10, rows: [[1, "solid", "浅蓝长托盒", [322]], [3, "divider", "双色长格盒", [29, 15, 320]],
    [4, "notch", "小桥口长盒", [19, 70]]] },
] as const;

export function extendedBoxCandidates(catalogue: Catalogue): BoxCandidate[] {
  const out: BoxCandidate[] = [];
  function simple(family: string, width: number, depth: number, layers: number, style: Style,
    name: string, colours: readonly number[], plateCourses: number, label: string) {
    const size = volumeTier(width, depth, layers);
    const b = buildBox({ size, width, depth, layers, style, maxPieces: BOX_SIZES[size].maxPieces, wallThickness: 1,
      colours, allowStackedPlates: plateCourses > 0, plateCourses }, catalogue);
    b.model.id = `box-${family}-${width}x${depth}-h${layers}`;
    b.model.name = name;
    out.push({ ...b, family: "box-" + family, series: "C", variantLabel: label,
      features: { plateWall: plateCourses === layers } });
  }

  for (const { family, width, depth, rows } of boxForms) for (const [layers, style, name, colours] of rows) {
    simple(family, width, depth, layers, style, name, colours, 0, `${width}×${depth} · ${layers} 层`);
  }
  for (const [width, depth, layers, name, colours] of [
    [4, 4, 1, "糖果板叠小碟", [29, 15, 322]], [4, 8, 2, "海盐板叠笔槽", [322, 15, 73]],
    [6, 10, 2, "夕阳板叠长盒", [320, 25, 14]],
  ] as const) simple("plate-wall", width, depth, layers, "stripe", name, colours, layers, `${width}×${depth} · 全薄板`);

  function grouped(family: string, w: number, d: number, cells: BoxCompartment[], name: string, colours: number[], suffix: string) {
    const layers = Math.max(...cells.map(c => c.layers)), size = volumeTier(w, d, layers);
    const cm = (n: number) => Number(n.toFixed(2));
    const largest = [...cells].sort((a, b) => b.width * b.depth * b.layers - a.width * a.depth * a.layers)[0];
    for (const shorterBricks of [false, true]) {
      const model = compartmentModel(catalogue, w, d, cells, colours, `box-${family}-${suffix}`, name, shorterBricks);
      out.push({ category: "box", series: "C", family: "box-" + family, variantLabel: `${w}×${d} · ${cells.length} 格 · 最高 ${layers} 层`,
        style: family, model, size, maxPieces: BOX_SIZES[size].maxPieces, width: w, depth: d, wallThickness: 1, layers,
        cavityCm: { width: cm(largest.width * 0.8), depth: cm(largest.depth * 0.8), height: cm(largest.layers * 0.96) },
        compartments: cells, features: { cavityReference: "按容积最大的单格计", compartmentCount: cells.length },
        variant: shorterBricks ? "short-bond" : "long-bond" });
    }
  }
  for (const [h, cx, cz, name, colours] of [[1, 2, 2, "海星四格碟", [322, 73, 14]],
    [2, 3, 2, "果冻四格盒", [29, 15, 320]], [4, 3, 3, "积木四格宝箱", [19, 70, 25]]] as const) {
    const cells: BoxCompartment[] = [];
    for (const [x, w] of [[1, cx], [cx + 2, 5 - cx]]) for (const [z, d] of [[1, cz], [cz + 2, 5 - cz]])
      cells.push({ x, z, width: w, depth: d, layers: h });
    grouped("four-grid", 8, 8, cells, name, [...colours], `8x8-h${h}`);
  }
  for (const [w, d, low, high, name, colours] of [[4, 8, 1, 3, "小台阶双格盒", [322, 15, 1]],
    [6, 8, 2, 4, "双色楼梯盒", [27, 19, 2]], [6, 10, 3, 5, "双层文具屋", [19, 320, 25]]] as const) {
    const near = Math.floor((d - 3) / 2);
    const cells = [{ x: 1, z: 1, width: w - 2, depth: near, layers: low },
      { x: 1, z: near + 2, width: w - 2, depth: d - near - 3, layers: high }];
    grouped("stepped", w, d, cells, name, [...colours], `${w}x${d}-h${low}-${high}`);
  }
  return out;
}
