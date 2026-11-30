// Authoring helpers for the fixed model library (models/fixed/*.json).
// Grid conventions follow docs/SPEC.md: x, z in studs, layer in plates (brick = 3), rot about +Y.
// Model "front" = -Z (small z), "left" = -X (small x). Review renders look from the front-left.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyse, checkModel, resolvePieces } from "../../core/checker";
import { worldShape } from "../../core/geometry";
import { makeCatalogue, type Catalogue, type CheckResult, type Model, type PartDef, type Placement, type Rot } from "../../core/types";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const readJson = (p: string) => JSON.parse(fs.readFileSync(path.join(root, p), "utf8"));
export const catalogue: Catalogue = makeCatalogue(readJson("catalog/parts.json"), readJson("catalog/colours.json"));

/** Short aliases → mould ids. */
export const ALIAS: Record<string, string> = {
  // bricks
  B11: "3005", B12: "3004", B13: "3622", B14: "3010", B16: "3009", B18: "3008",
  B22: "3003", B23: "3002", B24: "3001", B26: "2456", BC: "2357",
  // plates
  P11: "3024", P12: "3023", P13: "3623", P14: "3710", P16: "3666", P18: "3460",
  P22: "3022", P23: "3021", P24: "3020", P26: "3795", P28: "3034", P44: "3031", P46: "3032", PC: "2420",
  // tiles
  T11: "3070", T12: "3069", T13: "63864", T14: "2431", T16: "6636", T22: "3068", T23: "26603", T24: "87079",
  TR1: "98138",
  // round
  R11: "6141", RB1: "3062", RB2: "3941", R22: "4032", CONE: "59900",
  // slopes / curves
  S12: "3040", S22: "3039", S13: "4286", S23: "3298", C11: "54200", C12: "85984",
  I12: "3665", I22: "3660", CU2: "15068", CU3: "50950", CB12: "11477", AR12: "6091",
  // v10-G new moulds
  GR12: "2412", TQ1: "25269", DC14: "93273", TR2: "14769", FLW: "24866", ARCH4: "3659",
  DOME2: "30367", TOOTH: "49668", CT1: "49307", CONE2: "3942", EYE_T: "98138p07", EYE_B: "3005pe1",
  // readable names
  "1x1 brick": "3005", "1x2 brick": "3004", "1x3 brick": "3622", "1x4 brick": "3010", "1x6 brick": "3009",
  "2x2 brick": "3003", "2x3 brick": "3002", "2x4 brick": "3001",
  "1x1 plate": "3024", "1x2 plate": "3023", "1x3 plate": "3623", "1x4 plate": "3710", "1x6 plate": "3666",
  "2x2 plate": "3022", "2x3 plate": "3021", "2x4 plate": "3020", "2x6 plate": "3795",
  "1x1 round plate": "6141", "1x1 round tile": "98138", "1x2 tile": "3069", "2x2 tile": "3068",
  "1x2 slope": "3040", "2x2 slope": "3039", "1x1 cheese": "54200",
};

export const C = {
  black: 0, blue: 1, green: 2, red: 4, yellow: 14, white: 15, tan: 19, orange: 25, lime: 27, pink: 29,
  brown: 70, lgrey: 71, dgrey: 72, mblue: 73, dred: 320, azure: 322,
} as const;

/** Direction argument:
 *  - rectangular parts: "x" (long side along world X, default) or "z";
 *  - slopes, cheese, curves, inverted slopes: the side the part descends / overhangs towards
 *    ("-z" = front, default; "+z", "-x", "+x"). At rot 0 these parts descend towards local -Z.
 *  - corner parts (2357, 2420): the missing corner, e.g. "+x+z" (rot 0). */
export type Dir = "x" | "z" | "-z" | "+z" | "-x" | "+x" | "+x+z" | "-x+z" | "-x-z" | "+x-z";

const FACE_ROT: Record<string, Rot> = { "-z": 0, "+x": 90, "+z": 180, "-x": 270 };
const CORNER_ROT: Record<string, Rot> = { "+x+z": 0, "-x+z": 90, "-x-z": 180, "+x-z": 270 };
const QUARTER_ROT: Record<string, Rot> = { "+x-z": 0, "+x+z": 90, "-x+z": 180, "-x-z": 270 };
const SYMMETRIC_CURVED = new Set(["3659", "93273", "49307"]);
const DIRECTIONAL_EXTRA = new Set(["49668", "3005pe1", "98138p07"]);
const directional = (pd: PartDef) =>
  (["slope", "slope-inverted", "curved"].includes(pd.kind) && !SYMMETRIC_CURVED.has(pd.id)) ||
  DIRECTIONAL_EXTRA.has(pd.id);

export function part(id: string): PartDef {
  const pid = ALIAS[id] ?? id;
  const pd = catalogue.parts.get(pid);
  if (!pd) throw new Error(`unknown part ${id}`);
  return pd;
}

export function rotFor(pd: PartDef, dir?: Dir): Rot {
  if (pd.id === "2357" || pd.id === "2420") {
    const r = CORNER_ROT[dir ?? "+x+z"];
    if (r === undefined) throw new Error(`corner part ${pd.id} needs a corner dir, got ${dir}`);
    return r;
  }
  if (pd.id === "25269") {
    const r = QUARTER_ROT[dir ?? "+x-z"];
    if (r === undefined) throw new Error(`quarter tile ${pd.id} needs a corner dir (+x-z/+x+z/-x+z/-x-z), got ${dir}`);
    return r;
  }
  if (directional(pd)) {
    const r = FACE_ROT[dir ?? "-z"];
    if (r === undefined) throw new Error(`directional part ${pd.id} needs -z/+z/-x/+x, got ${dir}`);
    return r;
  }
  if (pd.w === pd.d) return 0;
  const longX = pd.w >= pd.d; // at rot 0 the long side is along X
  const want = dir ?? "x";
  if (want !== "x" && want !== "z") throw new Error(`rectangular part ${pd.id} takes "x" or "z", got ${dir}`);
  return (want === "x") === longX ? 0 : 90;
}

/** One placement. `x, z` = min corner of the rotated footprint, `layer` in plates. */
export function p(id: string, colour: number | "any", x: number, z: number, layer: number, dir?: Dir, region?: string): Placement {
  const pd = part(id);
  const pl: Placement = { part: pd.id, colour, x, z, layer, rot: rotFor(pd, dir) };
  if (region) pl.region = region;
  return pl;
}

/** Give every placement in `list` that has no region the region `name`. */
export function reg(name: string, list: Placement[]): Placement[] {
  return list.map((q) => (q.region ? q : { ...q, region: name }));
}

export interface Design {
  id: string;
  name: string;
  theme: string;
  difficulty?: number;
  pieces: Placement[];
}

/**
 * Deterministic auto-stepper: bottom-up steps of ≤ 4 pieces. Step 1 = the 1–4 pieces standing on
 * the table. A later piece may join the current step
 * only when every piece it rests on (stud joint or body contact) is in an earlier step and it is
 * stud-connected to a piece of an earlier step. Each step takes the lowest eligible
 * layer first, then fills up with eligible pieces at most one brick higher.
 */
export function autoStep(pieces: Placement[]): Placement[][] {
  const tmp: Model = { id: "tmp", name: "tmp", steps: pieces.map((q) => [q]) };
  const res = resolvePieces(tmp, catalogue);
  if (res.length !== pieces.length) throw new Error("unknown part in design");
  const an = analyse(res);
  const N = res.length;
  const below: Set<number>[] = Array.from({ length: N }, () => new Set());
  const studBelow: Set<number>[] = Array.from({ length: N }, () => new Set());
  for (const c of an.connections) {
    below[c.upper].add(c.lower);
    studBelow[c.upper].add(c.lower);
  }
  // body contact (e.g. a tile resting on a slope's flat part)
  const topAt = new Map<string, number[]>();
  res.forEach((pc, i) => {
    const L = pc.shape.layer + pc.shape.h;
    for (const [x, z] of pc.shape.occupied) {
      const k = `${x},${z},${L}`;
      (topAt.get(k) ?? topAt.set(k, []).get(k)!).push(i);
    }
  });
  res.forEach((pc, i) => {
    for (const [x, z] of pc.shape.occupied) for (const l of topAt.get(`${x},${z},${pc.shape.layer}`) ?? []) if (l !== i) below[i].add(l);
  });
  const stepOf = new Array<number>(N).fill(-1);
  const order = [...Array(N).keys()].sort(
    (a, b) => pieces[a].layer - pieces[b].layer || pieces[a].z - pieces[b].z || pieces[a].x - pieces[b].x || a - b,
  );
  const steps: number[][] = [];
  let placed = 0;
  // checker rule 6 is literal (PROGRESS D13): only step 1 may stand on the table, so every
  // layer-0 piece goes into step 1 (at most 4).
  const base = order.filter((i) => pieces[i].layer === 0);
  if (!base.length || base.length > 4) throw new Error(`${base.length} pieces stand on the table (need 1–4, all in step 1)`);
  for (const i of base) stepOf[i] = 0;
  steps.push(base);
  placed = base.length;
  while (placed < N) {
    const s = steps.length;
    const eligible = (i: number) =>
      stepOf[i] < 0 &&
      [...below[i]].every((l) => stepOf[l] >= 0 && stepOf[l] < s) &&
      ([...studBelow[i]].some((l) => stepOf[l] >= 0 && stepOf[l] < s));
    const cand = order.filter(eligible);
    if (!cand.length) throw new Error(`auto-stepper stuck: ${N - placed} pieces cannot be placed (held only from above?)`);
    const L0 = pieces[cand[0]].layer;
    const step: number[] = [];
    for (const i of cand) if (pieces[i].layer === L0 && step.length < 4) step.push(i);
    // fill small steps with eligible pieces up to one brick higher (keeps step count low)
    if (step.length < 4) for (const i of cand) if (!step.includes(i) && pieces[i].layer <= L0 + 3 && pieces[i].layer > L0 && step.length < 4 && step.length < 2) step.push(i);
    for (const i of step) stepOf[i] = s;
    placed += step.length;
    steps.push(step);
  }
  return steps.map((st) => st.map((i) => pieces[i]));
}

/** Centre of mass inside the support polygon of the table-contact cells (convex hull). */
export function standsOnTable(pieces: Placement[]): { ok: boolean; com: [number, number] } {
  let mx = 0, mz = 0, m = 0;
  const contact: Array<[number, number]> = [];
  for (const q of pieces) {
    const pd = part(q.part);
    const sh = worldShape(pd, q);
    for (const [x, z] of sh.occupied) {
      const w = pd.h;
      mx += (x + 0.5) * w; mz += (z + 0.5) * w; m += w;
      if (q.layer === 0) contact.push([x, z], [x + 1, z], [x, z + 1], [x + 1, z + 1]);
    }
  }
  const com: [number, number] = [mx / m, mz / m];
  const hull = convexHull(contact);
  return { ok: insideHull(hull, com), com };
}

function convexHull(pts: Array<[number, number]>): Array<[number, number]> {
  const s = [...new Map(pts.map((q) => [`${q[0]},${q[1]}`, q])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (s.length < 3) return s;
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Array<[number, number]> = [], hi: Array<[number, number]> = [];
  for (const q of s) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of [...s].reverse()) { while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}

function insideHull(h: Array<[number, number]>, q: [number, number]): boolean {
  if (h.length < 3) return false;
  // strictly inside with a small margin (0.05 stud)
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length];
    const cr = (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (cr / len < 0.05) return false;
  }
  return true;
}

export function difficultyFor(pieces: number): number {
  return pieces <= 12 ? 1 : pieces <= 22 ? 2 : 3;
}

/** A region must have one designer colour; mixed regions (e.g. multicolour sprinkles) are split
 *  into "<region>-<colour name>" so the matcher never forces them to one colour. */
export function normaliseRegions(pieces: Placement[]): Placement[] {
  const colours = new Map<string, Set<string>>();
  for (const q of pieces) if (q.region) (colours.get(q.region) ?? colours.set(q.region, new Set()).get(q.region)!).add(String(q.colour));
  const name = (c: number | "any") => (c === "any" ? "any" : (Object.entries(C).find(([, v]) => v === c)?.[0] ?? String(c)));
  return pieces.map((q) => (q.region && colours.get(q.region)!.size > 1 ? { ...q, region: `${q.region}-${name(q.colour)}` } : q));
}

export function toModel(d: Design): Model {
  const steps = autoStep(normaliseRegions(d.pieces));
  return { id: d.id, name: d.name, theme: d.theme, difficulty: d.difficulty ?? difficultyFor(d.pieces.length), steps };
}

export function check(m: Model): CheckResult {
  return checkModel(m, catalogue); // default options = literal rule 6 (as tools/build-library.ts)
}
