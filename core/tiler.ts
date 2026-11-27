// Tiler: fill an adaptive shape with rectangular bricks/plates from an inventory
// (docs/SPEC.md "Adaptive shapes and tiler"). No DOM, no Node APIs.
//
// Strict rule 6: only step 1 may stand on the table, so layer 0 of every tiling uses ≤ 4 pieces.
// Shapes may start with a plate base layer (layer unit "plate") under brick layers.
import { assignColours, makeStock, type Stock } from "./assign";
import { checkModel } from "./checker";
import { isFullRect, rotatedSize } from "./geometry";
import {
  DEFAULT_COLOUR,
  type AdaptiveFamily,
  type AdaptiveShape,
  type AdaptiveUnit,
  type Catalogue,
  type CheckResult,
  type InventoryItem,
  type MissingItem,
  type Model,
  type PartDef,
  type Placement,
  type Rot,
} from "./types";

/** Rectangular bricks the tiler may use (unit "brick"). */
export const TILER_BRICKS = ["3005", "3004", "3622", "3010", "3009", "3008", "3003", "3002", "3001", "2456"];
/**
 * Rectangular plates the tiler may use (unit "plate"). 3031 (4×4) and 3032 (4×6) are added to the
 * spec list because base layers must be covered with ≤ 4 pieces.
 */
export const TILER_PLATES = ["3024", "3023", "3623", "3710", "3666", "3460", "3022", "3021", "3020", "3795", "3034", "3031", "3032"];

export const UNIT_HEIGHT: Record<AdaptiveUnit, number> = { brick: 3, plate: 1 };

export interface TileOptions {
  /** DFS node budget per layer (default 6000) */
  nodeBudget?: number;
  /** maximum pieces per step (default 4) */
  stepSize?: number;
  /** maximum pieces on the table, i.e. in layer 0 / step 1 (default 4) */
  maxBasePieces?: number;
}

export interface TileResult {
  model: Model;
  /** fully buildable from the inventory and passes the (strict) checker */
  ok: boolean;
  /** pieces the inventory lacks to build `model` (colour = region colour or 71) */
  missing: MissingItem[];
  /** per placement: an inventory brick is available for it */
  assigned: boolean[][];
  /** strict checker result for `model` (structure only; missing pieces do not affect it) */
  check: CheckResult;
  /** number of seam edges that continue straight through two layers */
  coincidentSeams: number;
  /** set when no tiling exists at all (e.g. layer 0 needs more than maxBasePieces pieces) */
  reason?: string;
}

export interface VariantResult extends TileResult {
  family: string;
  variant: AdaptiveShape;
  /** number of variants actually tiled (after the quick feasibility filter) */
  tried: number;
}

interface Cand {
  part: string;
  rot: Rot;
  W: number;
  D: number;
  area: number;
  offs: Array<[number, number]>;
}

interface LayerPiece {
  cand: Cand;
  x: number;
  z: number;
  cells: number[];
}

const K = 4096;
const OFF = 2048;
const key = (x: number, z: number) => (x + OFF) * K + (z + OFF);
const unkey = (k: number): [number, number] => [Math.floor(k / K) - OFF, (k % K) - OFF];

const PIECE = 1;
const PACE = 1.5;
const WEAK = 3;
const SEAM = 2;
const OVER = 1000;
const COMP = 30;
const DEAD = 100000;

interface Strategy {
  /** mould → count still available for this layer */
  avail: (layerIdx: number, part: string) => number;
  /** penalty per piece beyond a mould's fair share for this layer (0 = off) */
  pace: number;
}

interface Ctx {
  cands: Cand[][]; // per layer
  maxArea: number[]; // per layer
  layerSets: Set<number>[];
  layerZ: number[];
  budget: number;
  budgetPass: number;
  maxBase: number;
}

interface Attempt {
  layers: LayerPiece[][];
  overuse: number;
  coincidentSeams: number;
  colours: ((layerIdx: number) => number) | null;
}

export function layerUnit(shape: AdaptiveShape, li: number): AdaptiveUnit {
  return shape.layers[li].unit ?? shape.unit;
}

/** Grid layer (in plates) of each shape layer: cumulative unit heights. */
export function layerHeights(shape: AdaptiveShape): number[] {
  const z: number[] = [];
  let acc = 0;
  shape.layers.forEach((_, li) => {
    z.push(acc);
    acc += UNIT_HEIGHT[layerUnit(shape, li)];
  });
  return z;
}

/** Shape volume in plate-cells (cells × unit height). Used to rank variants by size. */
export function shapeVolume(shape: AdaptiveShape): number {
  return shape.layers.reduce((n, l, li) => n + l.cells.length * UNIT_HEIGHT[layerUnit(shape, li)], 0);
}

export function tilerMoulds(catalogue: Catalogue, unit: AdaptiveUnit): PartDef[] {
  return (unit === "plate" ? TILER_PLATES : TILER_BRICKS)
    .map((id) => catalogue.parts.get(id))
    .filter((p): p is PartDef => !!p && isFullRect(p) && p.h === UNIT_HEIGHT[unit]);
}

function candidates(moulds: PartDef[]): Cand[] {
  const cands: Cand[] = [];
  for (const m of moulds) {
    const rots: Rot[] = m.w === m.d ? [0] : [0, 90];
    for (const rot of rots) {
      const [W, D] = rotatedSize(m.w, m.d, rot);
      const offs: Array<[number, number]> = [];
      for (let a = 0; a < W; a++) for (let b = 0; b < D; b++) offs.push([a, b]);
      cands.push({ part: m.id, rot, W, D, area: W * D, offs });
    }
  }
  return cands;
}

export function tileShape(
  shape: AdaptiveShape,
  inventory: InventoryItem[],
  catalogue: Catalogue,
  opts: TileOptions = {},
): TileResult {
  const stock = makeStock(inventory, (id) => catalogue.parts.has(id));
  return tileWithStock(shape, stock, catalogue, opts);
}

function tileWithStock(shape: AdaptiveShape, stock: Stock, catalogue: Catalogue, opts: TileOptions): TileResult {
  const units: AdaptiveUnit[] = shape.layers.map((_, li) => layerUnit(shape, li));
  const mouldsByUnit = { brick: tilerMoulds(catalogue, "brick"), plate: tilerMoulds(catalogue, "plate") };
  const candsByUnit = { brick: candidates(mouldsByUnit.brick), plate: candidates(mouldsByUnit.plate) };
  const layerSets = shape.layers.map((l) => new Set(l.cells.map(([x, z]) => key(x, z))));
  const regions = shape.layers.map((l) => l.region || "main");
  const ctx: Ctx = {
    cands: units.map((u) => candsByUnit[u]),
    maxArea: units.map((u) => Math.max(0, ...candsByUnit[u].map((c) => c.area))),
    layerSets,
    layerZ: layerHeights(shape),
    budget: opts.nodeBudget ?? 6000,
    budgetPass: 0,
    maxBase: opts.maxBasePieces ?? 4,
  };
  const area = (id: string) => {
    const p = catalogue.parts.get(id)!;
    return p.w * p.d;
  };

  // Attempts: (a) one colour per region, then (b) mixed colours; each without and with "pacing"
  // (spread each mould over the remaining layers instead of using the biggest bricks up early).
  const plan = regionColourPlan(shape, units, regions, stock, mouldsByUnit, area);
  const total = (part: string) => {
    let n = 0;
    for (const c of stock.get(part)?.values() ?? []) n += c;
    return n;
  };
  const single = (pace: number): Attempt | null => {
    if (!plan) return null;
    const used = new Map<string, number>();
    const k = (li: number, part: string) => `${part}|${plan.get(regions[li])}`;
    const strat: Strategy = {
      avail: (li, part) => (stock.get(part)?.get(plan.get(regions[li])!) ?? 0) - (used.get(k(li, part)) ?? 0),
      pace,
    };
    const res = runLayers(ctx, strat, (li, part) => used.set(k(li, part), (used.get(k(li, part)) ?? 0) + 1));
    return res && { ...res, colours: (li) => plan.get(regions[li])! };
  };
  const mixed = (pace: number): Attempt | null => {
    const used = new Map<string, number>();
    const strat: Strategy = { avail: (_li, part) => total(part) - (used.get(part) ?? 0), pace };
    const res = runLayers(ctx, strat, (_li, part) => used.set(part, (used.get(part) ?? 0) + 1));
    return res && { ...res, colours: null };
  };
  const groups: Array<Array<() => Attempt | null>> = [
    [() => single(0), () => single(PACE)],
    [() => mixed(0), () => mixed(PACE)],
  ];

  let best: TileResult | null = null;
  for (const group of groups) {
    let bestOk: TileResult | null = null;
    for (const att of group) {
      const a = att();
      if (!a) continue;
      const r = finish(shape, a, regions, stock, catalogue, ctx.layerZ, opts.stepSize ?? 4);
      if (r.ok) {
        if (!bestOk || quality(r) < quality(bestOk)) bestOk = r;
        if (r.coincidentSeams === 0) break;
      } else if (!best || rank(r) < rank(best)) best = r;
    }
    if (bestOk) return bestOk;
  }
  if (best) return best;
  return infeasible(shape, catalogue, `no tiling: layer 0 needs more than ${ctx.maxBase} pieces or a cell cannot be held`);
}

function infeasible(shape: AdaptiveShape, catalogue: Catalogue, reason: string): TileResult {
  const model: Model = { id: shape.id, name: shape.name, theme: shape.theme, difficulty: shape.difficulty ?? 1, steps: [] };
  const check = checkModel(model, catalogue);
  return {
    model,
    ok: false,
    missing: [],
    assigned: [],
    check: { ...check, ok: false, errors: [{ code: "step_size", message: reason, placements: [] }] },
    coincidentSeams: 0,
    reason,
  };
}

function quality(r: TileResult): number {
  return r.coincidentSeams * 100 + r.model.steps.reduce((n, s) => n + s.length, 0);
}

function rank(r: TileResult): number {
  return (r.check.ok ? 0 : 1e6) + r.missing.reduce((s, m) => s + m.count, 0);
}

function hash(n: number): number {
  let h = n | 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}

function regionColourPlan(
  shape: AdaptiveShape,
  units: AdaptiveUnit[],
  regions: string[],
  stock: Stock,
  moulds: Record<AdaptiveUnit, PartDef[]>,
  area: (id: string) => number,
): Map<string, number> | null {
  // need per region and unit (cells), units available per colour and unit (cells)
  const need = new Map<string, { brick: number; plate: number }>();
  shape.layers.forEach((l, i) => {
    const n = need.get(regions[i]) ?? { brick: 0, plate: 0 };
    n[units[i]] += l.cells.length;
    need.set(regions[i], n);
  });
  const have = new Map<number, { brick: number; plate: number }>();
  for (const u of ["brick", "plate"] as const)
    for (const m of moulds[u])
      for (const [c, n] of stock.get(m.id) ?? []) {
        const h = have.get(c) ?? { brick: 0, plate: 0 };
        h[u] += n * area(m.id);
        have.set(c, h);
      }
  const plan = new Map<string, number>();
  const order = [...need.entries()].sort((a, b) => b[1].brick * 3 + b[1].plate - (a[1].brick * 3 + a[1].plate) || (a[0] < b[0] ? -1 : 1));
  for (const [r, n] of order) {
    let bc: number | null = null;
    let bu = -1;
    for (const [c, h] of have) {
      if (h.brick < n.brick || h.plate < n.plate) continue;
      const u = h.brick * 3 + h.plate;
      if (u > bu || (u === bu && c < bc!)) {
        bc = c;
        bu = u;
      }
    }
    if (bc === null) return null;
    plan.set(r, bc);
    const h = have.get(bc)!;
    h.brick -= n.brick;
    h.plate -= n.plate;
  }
  return plan;
}

function runLayers(ctx: Ctx, strat: Strategy, consume: (li: number, part: string) => void): Omit<Attempt, "colours"> | null {
  const layers: LayerPiece[][] = [];
  let overuse = 0;
  let seams = 0;
  const all: Array<{ li: number; cells: number[] }> = [];
  for (let li = 0; li < ctx.layerSets.length; li++) {
    const r = tileLayer(ctx, li, layers[li - 1] ?? null, strat, all);
    if (!r) return null;
    layers.push(r.pieces);
    overuse += r.overuse;
    seams += r.seams;
    for (const p of r.pieces) {
      consume(li, p.cand.part);
      all.push({ li, cells: p.cells });
    }
  }
  return { layers, overuse, coincidentSeams: seams };
}

function tileLayer(
  ctx: Ctx,
  li: number,
  below: LayerPiece[] | null,
  strat: Strategy,
  prior: Array<{ li: number; cells: number[] }>,
): { pieces: LayerPiece[]; overuse: number; seams: number } | null {
  const cells = ctx.layerSets[li];
  const cands = ctx.cands[li];
  const maxArea = ctx.maxArea[li];
  const maxPieces = li === 0 ? ctx.maxBase : Infinity;
  const belowSet = ctx.layerSets[li - 1] ?? null;
  const aboveSet = ctx.layerSets[li + 1] ?? null;
  const single = ctx.layerSets.length === 1;
  const last = li === ctx.layerSets.length - 1;
  if (!cells.size) return { pieces: [], overuse: 0, seams: 0 };
  if (cells.size > maxPieces * maxArea) return null;
  const order = [...cells].sort((a, b) => {
    const [ax, az] = unkey(a);
    const [bx, bz] = unkey(b);
    return az - bz || ax - bx;
  });
  const belowOwner = new Map<number, number>();
  below?.forEach((p, i) => p.cells.forEach((c) => belowOwner.set(c, i)));

  const owner = new Map<number, number>();
  const placed: LayerPiece[] = [];
  const usedHere = new Map<string, number>();
  let best: { pieces: LayerPiece[]; cost: number; overuse: number; seams: number } | null = null;
  let nodes = 0;
  let tieRank = new Map<Cand, number>();
  const jitter = (a: Cand, b: Cand) => tieRank.get(a)! - tieRank.get(b)!;
  let overuse = 0;
  let seams = 0;

  // fair share of a mould for this layer: stock left × this layer's cells / cells left (this layer and above)
  let cellsLeft = 0;
  for (let l = li; l < ctx.layerSets.length; l++) cellsLeft += ctx.layerSets[l].size;
  const share = new Map<string, number>();
  const fairShare = (part: string): number => {
    let v = share.get(part);
    if (v === undefined) share.set(part, (v = Math.ceil((Math.max(0, strat.avail(li, part)) * cells.size) / cellsLeft)));
    return v;
  };

  // seams continuing the seam below (each boundary edge counted half; both sides add up to one)
  const seamCost = (pc: number[], inPiece: Set<number>): number => {
    if (!below) return 0;
    let s = 0;
    for (const k of pc) {
      const [x, z] = unkey(k);
      for (const n of [key(x + 1, z), key(x - 1, z), key(x, z + 1), key(x, z - 1)]) {
        if (!cells.has(n) || inPiece.has(n)) continue;
        const b1 = belowOwner.get(k);
        const b2 = belowOwner.get(n);
        if (b1 !== undefined && b2 !== undefined && b1 !== b2) s++;
      }
    }
    return s / 2;
  };

  const leafCost = (): number => {
    const pieces = [...prior, ...placed.map((p) => ({ li, cells: p.cells }))];
    const parent = pieces.map((_, i) => i);
    const find = (a: number): number => (parent[a] === a ? a : (parent[a] = find(parent[a])));
    const byLayerCell = new Map<string, number>();
    pieces.forEach((p, i) => p.cells.forEach((c) => byLayerCell.set(`${p.li}:${c}`, i)));
    pieces.forEach((p, i) => {
      if (p.li === 0) return;
      for (const c of p.cells) {
        const j = byLayerCell.get(`${p.li - 1}:${c}`);
        if (j !== undefined) parent[find(i)] = find(j);
      }
    });
    const roots = new Set<number>();
    const live = new Set<number>();
    pieces.forEach((p, i) => {
      const r = find(i);
      roots.add(r);
      if (p.li === li) live.add(r);
    });
    if (single) return 0;
    if (last) return (roots.size - 1) * DEAD;
    return (roots.size - live.size) * DEAD + (roots.size - 1) * COMP;
  };

  // the budget only stops the search once a connected solution exists (else up to 10× budget)
  const limit = () => (best && best.cost < DEAD ? ctx.budgetPass : ctx.budgetPass * 10);
  const dfs = (cost: number, disc: number) => {
    if (best && nodes > limit()) return;
    const left = cells.size - owner.size;
    if (best && cost + (left > 0 ? PIECE : 0) >= best.cost) return;
    if (left > 0 && left > (maxPieces - placed.length) * maxArea) return;
    let anchor: number | undefined;
    for (const c of order)
      if (!owner.has(c)) {
        anchor = c;
        break;
      }
    if (anchor === undefined) {
      const total = cost + leafCost();
      if (!best || total < best.cost) best = { pieces: placed.slice(), cost: total, overuse, seams };
      return;
    }
    const [ax, az] = unkey(anchor);
    const opts: Array<{ cand: Cand; pc: number[]; add: number; over: number; s: number }> = [];
    for (const cand of cands) {
      nodes++;
      const pc: number[] = [];
      let fits = true;
      for (const [a, b] of cand.offs) {
        const k = key(ax + a, az + b);
        if (!cells.has(k) || owner.has(k)) {
          fits = false;
          break;
        }
        pc.push(k);
      }
      if (!fits) continue;
      let down = 0;
      let up = 0;
      for (const k of pc) {
        if (belowSet?.has(k)) down++;
        if (aboveSet?.has(k)) up++;
      }
      if (!single) {
        if (li > 0 && down === 0) continue;
        if (cand.area > 1 ? down + up < 2 : down + up < 1) continue;
      }
      const s = seamCost(pc, new Set(pc));
      const avail = strat.avail(li, cand.part) - (usedHere.get(cand.part) ?? 0);
      const over = avail > 0 ? 0 : 1;
      const paced = strat.pace > 0 && (usedHere.get(cand.part) ?? 0) >= fairShare(cand.part) ? strat.pace : 0;
      // avoid long pieces that rest on a single stud below (allowed when held from above too)
      const weak = li > 0 && cand.area > 1 && down === 1 ? WEAK : 0;
      opts.push({ cand, pc, add: PIECE + SEAM * s + OVER * over + paced + weak, over, s });
    }
    opts.sort((p, q) => p.over - q.over || p.add - q.add || q.cand.area - p.cand.area || jitter(p.cand, q.cand));
    for (let oi = 0; oi < opts.length; oi++) {
      // limited discrepancy search: taking a non-first option spends one discrepancy
      if (oi > 0 && disc <= 0) break;
      const { cand, pc, add, over, s } = opts[oi];
      const idx = placed.length;
      placed.push({ cand, x: ax, z: az, cells: pc });
      for (const k of pc) owner.set(k, idx);
      usedHere.set(cand.part, (usedHere.get(cand.part) ?? 0) + 1);
      overuse += over;
      seams += s;
      dfs(cost + add, oi > 0 ? disc - 1 : disc);
      seams -= s;
      overuse -= over;
      usedHere.set(cand.part, usedHere.get(cand.part)! - 1);
      for (const k of pc) owner.delete(k);
      placed.pop();
      if (best && nodes > limit()) return;
    }
  };
  // passes: limited discrepancy search with 0, 1, 2 deviations from the greedy choice (cheap,
  // varies early decisions), then a plain depth-first pass with different tie-breaking; the
  // best solution so far bounds later passes
  const passes = [0, 1, 2, Infinity];
  passes.forEach((disc, pass) => {
    tieRank = new Map(cands.map((c, i) => [c, disc !== Infinity ? i : hash(i * 7919 + pass * 104729 + li * 31)]));
    nodes = 0;
    ctx.budgetPass = Math.ceil(ctx.budget / passes.length);
    dfs(0, disc);
  });
  if (!best) return null;
  const b = best as { pieces: LayerPiece[]; overuse: number; seams: number };
  return { pieces: b.pieces, overuse: b.overuse, seams: b.seams };
}

function finish(
  shape: AdaptiveShape,
  att: Attempt,
  regions: string[],
  stock: Stock,
  catalogue: Catalogue,
  layerZ: number[],
  stepSize: number,
): TileResult {
  type Flat = { li: number; p: LayerPiece; placement: Placement };
  const flat: Flat[] = [];
  att.layers.forEach((pieces, li) =>
    pieces.forEach((p) =>
      flat.push({
        li,
        p,
        placement: {
          part: p.cand.part,
          colour: att.colours ? att.colours(li) : "any",
          x: p.x,
          z: p.z,
          layer: layerZ[li],
          rot: p.cand.rot,
          region: regions[li],
        },
      }),
    ),
  );
  flat.sort((a, b) => a.li - b.li || a.p.z - b.p.z || a.p.x - b.p.x);

  // colours: fixed per region (attempt a) or assigned from stock; null = missing
  const colours = assignColours(flat.map((f) => f.placement), stock);
  const regionColour = new Map<string, Map<number, number>>();
  flat.forEach((f, i) => {
    const c = colours[i];
    if (c === null) return;
    const r = f.placement.region!;
    let m = regionColour.get(r);
    if (!m) regionColour.set(r, (m = new Map()));
    m.set(c, (m.get(c) ?? 0) + 1);
  });
  const majority = (r: string): number => {
    const m = regionColour.get(r);
    if (!m) return DEFAULT_COLOUR;
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  };
  const missingMap = new Map<string, MissingItem>();
  const assignedFlat: boolean[] = [];
  flat.forEach((f, i) => {
    const c = colours[i];
    if (c === null) {
      const col = majority(f.placement.region!);
      f.placement.colour = col;
      const k = `${f.placement.part}|${col}`;
      const m = missingMap.get(k);
      if (m) m.count++;
      else missingMap.set(k, { part: f.placement.part, colour: col, count: 1 });
      assignedFlat.push(false);
    } else {
      f.placement.colour = c;
      assignedFlat.push(true);
    }
  });

  // steps: step 1 = the pieces on the table (≤ 4); every later piece sits on an earlier step
  const steps: Placement[][] = [];
  const assigned: boolean[][] = [];
  const stepOf = new Map<number, number>();
  const cellOwner = new Map<string, number>();
  flat.forEach((f, i) => f.p.cells.forEach((c) => cellOwner.set(`${f.li}:${c}`, i)));
  let cur: number[] = [];
  const close = () => {
    if (!cur.length) return;
    const si = steps.length;
    steps.push(cur.map((i) => flat[i].placement));
    assigned.push(cur.map((i) => assignedFlat[i]));
    cur.forEach((i) => stepOf.set(i, si));
    cur = [];
  };
  flat.forEach((f, i) => {
    if (cur.length >= stepSize) close();
    if (f.li > 0) {
      let early = false;
      for (const c of f.p.cells) {
        const j = cellOwner.get(`${f.li - 1}:${c}`);
        if (j !== undefined && stepOf.has(j)) early = true;
      }
      if (!early) close();
    }
    cur.push(i);
  });
  close();

  const model: Model = {
    id: shape.id,
    name: shape.name,
    theme: shape.theme,
    difficulty: shape.difficulty ?? 1,
    steps,
  };
  const check = checkModel(model, catalogue);
  const missing = [...missingMap.values()].sort((a, b) => (a.part < b.part ? -1 : a.part > b.part ? 1 : a.colour - b.colour));
  return { model, ok: check.ok && missing.length === 0, missing, assigned, check, coincidentSeams: att.coincidentSeams };
}

/**
 * Cheap necessary conditions before tiling a variant: enough area per unit, and layer 0
 * coverable by the 4 largest available pieces of its unit.
 */
export function quickFeasible(shape: AdaptiveShape, stock: Stock, catalogue: Catalogue, maxBase = 4): boolean {
  const need = { brick: 0, plate: 0 };
  shape.layers.forEach((l, li) => (need[layerUnit(shape, li)] += l.cells.length));
  for (const u of ["brick", "plate"] as const) {
    if (!need[u]) continue;
    let have = 0;
    for (const m of tilerMoulds(catalogue, u)) for (const n of stock.get(m.id)?.values() ?? []) have += n * m.w * m.d;
    if (have < need[u]) return false;
  }
  if (!shape.layers.length) return false;
  const baseUnit = layerUnit(shape, 0);
  const areas: number[] = [];
  for (const m of tilerMoulds(catalogue, baseUnit)) {
    let n = 0;
    for (const c of stock.get(m.id)?.values() ?? []) n += c;
    for (let i = 0; i < Math.min(n, maxBase); i++) areas.push(m.w * m.d);
  }
  areas.sort((a, b) => b - a);
  return areas.slice(0, maxBase).reduce((s, a) => s + a, 0) >= shape.layers[0].cells.length;
}

/** Treat a plain shape as a family with one variant. */
export function asFamily(f: AdaptiveFamily | AdaptiveShape): AdaptiveFamily {
  if ("variants" in f) return f;
  return { id: f.id, name: f.name, theme: f.theme, difficulty: f.difficulty, variants: [f] };
}

/**
 * Pick the largest variant (by volume) that is fully buildable from the inventory and passes the
 * strict checker. If none is, return the structurally valid partial result with the fewest
 * missing pieces (ties: larger variant); `ok` is then false.
 */
export function tileBestVariant(
  family: AdaptiveFamily | AdaptiveShape,
  inventory: InventoryItem[],
  catalogue: Catalogue,
  opts: TileOptions = {},
): VariantResult {
  const fam = asFamily(family);
  const stock = makeStock(inventory, (id) => catalogue.parts.has(id));
  const variants = [...fam.variants].sort((a, b) => shapeVolume(b) - shapeVolume(a) || (a.id < b.id ? -1 : 1));
  let tried = 0;
  let partial: { r: TileResult; v: AdaptiveShape } | null = null;
  const consider = (r: TileResult, v: AdaptiveShape) => {
    if (!r.check.ok) return;
    const miss = r.missing.reduce((s, m) => s + m.count, 0);
    const pm = partial ? partial.r.missing.reduce((s, m) => s + m.count, 0) : Infinity;
    if (miss < pm) partial = { r, v };
  };
  // search with a small node budget; re-tile the winner with the full budget for better seams
  const search: TileOptions = { ...opts, nodeBudget: Math.min(opts.nodeBudget ?? 6000, 1500) };
  for (const v of variants) {
    if (!quickFeasible(v, stock, catalogue, opts.maxBasePieces ?? 4)) continue;
    tried++;
    const r = tileWithStock(v, stock, catalogue, search);
    if (r.ok) {
      const full = r.coincidentSeams > 0 ? tileWithStock(v, stock, catalogue, opts) : r;
      const pick = full.ok && quality(full) <= quality(r) ? full : r;
      return { ...pick, family: fam.id, variant: v, tried };
    }
    consider(r, v);
  }
  if (!partial) {
    // nothing passed the quick filter: propose the smallest variants with missing pieces
    for (const v of [...variants].reverse().slice(0, 3)) {
      tried++;
      consider(tileWithStock(v, stock, catalogue, search), v);
    }
  }
  if (partial) {
    const p = partial as { r: TileResult; v: AdaptiveShape };
    return { ...p.r, family: fam.id, variant: p.v, tried };
  }
  const v = variants[variants.length - 1];
  return { ...infeasible(v, catalogue, "no variant can be tiled"), family: fam.id, variant: v, tried };
}
