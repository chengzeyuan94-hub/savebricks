// Parametric adaptive shapes: expand models/adaptive/<id>.json sources into size variants.
import type { AdaptiveFamily, AdaptiveLayer, AdaptiveShape, AdaptiveSource, AdaptiveUnit, Cell } from "./types";

type Params = Record<string, number | string>;

function rect(x0: number, z0: number, w: number, d: number, holes: Array<[number, number, number, number]> = []): Cell[] {
  const out: Cell[] = [];
  for (let x = x0; x < x0 + w; x++)
    for (let z = z0; z < z0 + d; z++) {
      if (holes.some(([a, b, W, D]) => x >= a && x < a + W && z >= b && z < b + D)) continue;
      out.push([x, z]);
    }
  return out;
}

const num = (p: Params, k: string, def: number) => (p[k] === undefined ? def : Number(p[k]));
const str = (p: Params, k: string, def: string) => (p[k] === undefined ? def : String(p[k]));

interface Built {
  suffix: string;
  label: string;
  unit: AdaptiveUnit;
  layers: AdaptiveLayer[];
}

/** wall: length × width footprint, `height` brick courses, optional plate base. */
function wall(p: Params): Built {
  const L = num(p, "length", 8);
  const H = num(p, "height", 3);
  const W = num(p, "width", 1);
  const base = str(p, "base", "none") === "plate";
  const layers: AdaptiveLayer[] = [];
  if (base) layers.push({ cells: rect(0, 0, L, W), region: "base", unit: "plate" });
  for (let i = 0; i < H; i++) layers.push({ cells: rect(0, 0, L, W), region: "wall" });
  return {
    suffix: `l${L}-h${H}-w${W}${base ? "-p" : ""}`,
    label: `长 ${L} · 高 ${H}${W > 1 ? ` · 厚 ${W}` : ""}${base ? " · 带底板" : ""}`,
    unit: "brick",
    layers,
  };
}

/** tower: solid footprint "AxB", `height` layers of `unit`, optional plate base; top layer is its own region. */
function tower(p: Params): Built {
  const [a, b] = str(p, "footprint", "2x2").split("x").map(Number);
  const n = num(p, "height", 4);
  const unit = str(p, "unit", "brick") as AdaptiveUnit;
  const base = str(p, "base", "none") === "plate";
  const layers: AdaptiveLayer[] = [];
  if (base) layers.push({ cells: rect(0, 0, a, b), region: "base", unit: "plate" });
  for (let i = 0; i < n; i++) layers.push({ cells: rect(0, 0, a, b), region: i === n - 1 && n >= 3 ? "top" : "body", unit });
  return {
    suffix: `${a}x${b}-h${n}${unit === "plate" ? "-plates" : ""}${base ? "-p" : ""}`,
    label: `${a}×${b} · ${unit === "plate" ? `${n} 层薄板` : `高 ${n}`}${base ? " · 带底板" : ""}`,
    unit,
    layers,
  };
}

/** pyramid: square tiers base, base−2, …, 2 (inset 1 per side), `tier` layers each, optional plate foot. */
function pyramid(p: Params): Built {
  const B = num(p, "base", 6);
  const unit = str(p, "unit", "brick") as AdaptiveUnit;
  const tier = num(p, "tier", 1);
  const foot = str(p, "foot", "none") === "plate";
  const layers: AdaptiveLayer[] = [];
  if (foot) layers.push({ cells: rect(0, 0, B, B), region: "base", unit: "plate" });
  for (let i = 0; 2 * i < B; i++) for (let t = 0; t < tier; t++) layers.push({ cells: rect(i, i, B - 2 * i, B - 2 * i), region: "stone", unit });
  return {
    suffix: `b${B}${unit === "plate" ? `-plates${tier}` : ""}${foot ? "-p" : ""}`,
    label: `底边 ${B}${unit === "plate" ? " · 薄板" : ""}${foot ? " · 带底板" : ""}`,
    unit,
    layers,
  };
}

/** stairs: `steps` treads of `depth`, `width` wide, rising along +x; optional plate base. */
function stairs(p: Params): Built {
  const n = num(p, "steps", 4);
  const d = num(p, "depth", 1);
  const w = num(p, "width", 2);
  const base = str(p, "base", "none") === "plate";
  const layers: AdaptiveLayer[] = [];
  if (base) layers.push({ cells: rect(0, 0, n * d, w), region: "base", unit: "plate" });
  for (let i = 0; i < n; i++) layers.push({ cells: rect(i * d, 0, (n - i) * d, w), region: "stairs" });
  return {
    suffix: `s${n}-d${d}-w${w}${base ? "-p" : ""}`,
    label: `${n} 级${d > 1 ? ` · 每级深 ${d}` : ""}${base ? " · 带底板" : ""}`,
    unit: "brick",
    layers,
  };
}

const HOUSES: Record<string, { w: number; d: number; h: number; door: [number, number, number]; label: string }> = {
  // door: [x, width, height in courses], always in the front wall (z = 0)
  tiny: { w: 4, d: 4, h: 2, door: [1, 1, 2], label: "迷你" },
  small: { w: 6, d: 4, h: 2, door: [2, 1, 2], label: "小" },
  medium: { w: 8, d: 6, h: 3, door: [3, 2, 2], label: "中" },
};
const THICK_HOUSES: Record<string, { w: number; d: number; h: number; door: [number, number, number]; label: string }> = {
  // 2-stud walls (built from 2×N bricks); door 2 wide through the whole wall thickness
  small: { w: 6, d: 6, h: 2, door: [2, 2, 2], label: "小" },
  medium: { w: 8, d: 6, h: 3, door: [3, 2, 2], label: "中" },
};

/** house shell: plate floor, brick walls (1 or 2 studs thick) with a door opening, optional flat plate roof. */
function house(p: Params): Built {
  const size = str(p, "size", "small");
  const t = num(p, "wall", 1);
  const H = (t === 2 ? THICK_HOUSES : HOUSES)[size];
  if (!H) throw new Error(`unknown house size ${size} (wall ${t})`);
  const roof = str(p, "roof", "plate") === "plate";
  const layers: AdaptiveLayer[] = [{ cells: rect(0, 0, H.w, H.d), region: "floor", unit: "plate" }];
  const [dx, dw, dh] = H.door;
  for (let i = 0; i < H.h; i++) {
    const holes: Array<[number, number, number, number]> = [[t, t, H.w - 2 * t, H.d - 2 * t]];
    if (i < dh) holes.push([dx, 0, dw, t]);
    layers.push({ cells: rect(0, 0, H.w, H.d, holes), region: "wall", unit: "brick" });
  }
  if (roof) layers.push({ cells: rect(0, 0, H.w, H.d), region: "roof", unit: "plate" });
  return {
    suffix: `${size}${t === 2 ? "-thick" : ""}${roof ? "-roof" : ""}`,
    label: `${H.label}号 ${H.w}×${H.d}${t === 2 ? " · 厚墙" : ""}${roof ? " · 平屋顶" : ""}`,
    unit: "brick",
    layers,
  };
}

const GENERATORS: Record<string, (p: Params) => Built> = { wall, tower, pyramid, stairs, house };

function cartesian(block: Record<string, Array<number | string>>): Params[] {
  let out: Params[] = [{}];
  for (const [k, vals] of Object.entries(block)) {
    const next: Params[] = [];
    for (const o of out) for (const v of vals) next.push({ ...o, [k]: v });
    out = next;
  }
  return out;
}

/** Expand a source (generator + parameter blocks) into a family of concrete variants. */
export function expandFamily(src: AdaptiveSource | AdaptiveFamily): AdaptiveFamily {
  if ("variants" in src) return src;
  const gen = GENERATORS[src.generator];
  if (!gen) throw new Error(`unknown adaptive generator ${src.generator}`);
  const seen = new Set<string>();
  const variants: AdaptiveShape[] = [];
  for (const block of src.params)
    for (const params of cartesian(block)) {
      const b = gen(params);
      const id = `${src.id}-${b.suffix}`;
      if (seen.has(id)) continue;
      seen.add(id);
      variants.push({
        id,
        name: src.name,
        theme: src.theme,
        difficulty: src.difficulty,
        unit: b.unit,
        layers: b.layers,
        family: src.id,
        label: b.label,
        params,
      });
    }
  return { id: src.id, name: src.name, theme: src.theme, difficulty: src.difficulty, variants };
}
