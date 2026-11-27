// Model checker: the 7 rules of docs/SPEC.md "Checker rules".
import { cellLayerKey, isRot, worldShape, type WorldShape } from "./geometry";
import type { Catalogue, CheckError, CheckResult, CheckStats, Model, PartDef, Placement, PlacementRef } from "./types";

export interface CheckOptions {
  /**
   * Rule 6 diagnostics only — never set in the product or build scripts. Default false: the
   * literal rule, every piece in step k > 1 stud-connects downward to a piece from an earlier
   * step, so only step 1 may stand on the table. true lets layer-0 pieces count as supported.
   */
  tableSupports?: boolean;
}

export interface Piece {
  ref: PlacementRef;
  step: number;
  placement: Placement;
  part: PartDef;
  shape: WorldShape;
}

/** A stud connection between a lower piece and an upper piece (indices into pieces). */
export interface Connection {
  lower: number;
  upper: number;
  studs: number;
}

export interface Analysis {
  pieces: Piece[];
  connections: Connection[];
  /** piece index → studs connected downward / upward */
  studsDown: number[];
  studsUp: number[];
}

/** Resolve placements to pieces with world shapes; unknown parts / invalid rot are skipped. */
export function resolvePieces(model: Model, catalogue: Catalogue): Piece[] {
  const pieces: Piece[] = [];
  model.steps.forEach((step, si) =>
    step.forEach((p, pi) => {
      const part = catalogue.parts.get(p.part);
      if (!part || !validPlacement(p)) return;
      pieces.push({ ref: [si, pi], step: si, placement: p, part, shape: worldShape(part, p) });
    }),
  );
  return pieces;
}

function validPlacement(p: Placement): boolean {
  return (
    isRot(p.rot) &&
    Number.isInteger(p.x) &&
    Number.isInteger(p.z) &&
    Number.isInteger(p.layer) &&
    p.layer >= 0
  );
}

/** Compute all stud connections between pieces. */
export function analyse(pieces: Piece[]): Analysis {
  const sockets = new Map<string, number[]>();
  pieces.forEach((pc, idx) => {
    for (const [x, z] of pc.shape.bottom) {
      const k = cellLayerKey(x, z, pc.shape.layer);
      const l = sockets.get(k);
      if (l) l.push(idx);
      else sockets.set(k, [idx]);
    }
  });
  const pair = new Map<number, number>(); // lower*N+upper → studs
  const N = pieces.length;
  pieces.forEach((pc, idx) => {
    const L = pc.shape.layer + pc.shape.h;
    for (const [x, z] of pc.shape.top) {
      const l = sockets.get(cellLayerKey(x, z, L));
      if (!l) continue;
      for (const up of l) {
        if (up === idx) continue;
        const k = idx * N + up;
        pair.set(k, (pair.get(k) ?? 0) + 1);
      }
    }
  });
  const connections: Connection[] = [];
  const studsDown = new Array(N).fill(0);
  const studsUp = new Array(N).fill(0);
  for (const [k, studs] of pair) {
    const lower = Math.floor(k / N);
    const upper = k % N;
    connections.push({ lower, upper, studs });
    studsUp[lower] += studs;
    studsDown[upper] += studs;
  }
  connections.sort((a, b) => a.lower - b.lower || a.upper - b.upper);
  return { pieces, connections, studsDown, studsUp };
}

function components(n: number, connections: Connection[]): number[] {
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (a: number): number => {
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]];
      a = parent[a];
    }
    return a;
  };
  for (const c of connections) {
    const a = find(c.lower);
    const b = find(c.upper);
    if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
  }
  return Array.from({ length: n }, (_, i) => find(i));
}

const refStr = (r: PlacementRef) => `step ${r[0] + 1} #${r[1] + 1}`;

export function checkModel(model: Model, catalogue: Catalogue, opts: CheckOptions = {}): CheckResult {
  const tableSupports = opts.tableSupports ?? false;
  const errors: CheckError[] = [];
  const steps = Array.isArray(model.steps) ? model.steps : [];

  // Rule 1: catalogue membership.
  steps.forEach((step, si) =>
    (step ?? []).forEach((p, pi) => {
      if (!catalogue.parts.has(p.part)) {
        errors.push({ code: "unknown_part", message: `${refStr([si, pi])}: unknown part "${p.part}"`, placements: [[si, pi]] });
      } else if (!validPlacement(p)) {
        errors.push({
          code: "unknown_part",
          message: `${refStr([si, pi])}: invalid placement (rot must be 0/90/180/270, x/z/layer integers, layer ≥ 0)`,
          placements: [[si, pi]],
        });
      }
      if (p.colour !== "any" && !(typeof p.colour === "number" && catalogue.colours.has(p.colour))) {
        errors.push({ code: "unknown_colour", message: `${refStr([si, pi])}: unknown colour ${JSON.stringify(p.colour)}`, placements: [[si, pi]] });
      }
    }),
  );

  const pieces = resolvePieces({ ...model, steps }, catalogue);
  const N = pieces.length;

  // Rule 2: overlap of occupied cells × body layers.
  const occ = new Map<string, number>();
  const overlapPairs = new Set<string>();
  pieces.forEach((pc, idx) => {
    for (const [x, z] of pc.shape.occupied) {
      for (let l = pc.shape.layer; l < pc.shape.layer + pc.shape.h; l++) {
        const k = cellLayerKey(x, z, l);
        const other = occ.get(k);
        if (other === undefined) occ.set(k, idx);
        else overlapPairs.add(`${other},${idx}`);
      }
    }
  });
  for (const s of overlapPairs) {
    const [a, b] = s.split(",").map(Number);
    errors.push({
      code: "overlap",
      message: `${refStr(pieces[a].ref)} (${pieces[a].part.id}) overlaps ${refStr(pieces[b].ref)} (${pieces[b].part.id})`,
      placements: [pieces[a].ref, pieces[b].ref],
    });
  }

  const an = analyse(pieces);

  // Rule 3: one connected component.
  const comp = components(N, an.connections);
  const sizes = new Map<number, number>();
  for (const c of comp) sizes.set(c, (sizes.get(c) ?? 0) + 1);
  let main = -1;
  let best = -1;
  for (const [c, s] of sizes) if (s > best || (s === best && c < main)) [main, best] = [c, s];
  if (sizes.size > 1) {
    const off = pieces.filter((_, i) => comp[i] !== main).map((p) => p.ref);
    errors.push({
      code: "disconnected",
      message: `model has ${sizes.size} separate parts; ${off.length} piece(s) not connected to the main body: ${off.map(refStr).join(", ")}`,
      placements: off,
    });
  }

  // Rule 4: bottom-up steps.
  // (a) no piece has a piece from an earlier step sitting on top of it (stud joint or body contact).
  const sitsOn = new Set<string>(); // "lower,upper"
  for (const c of an.connections) sitsOn.add(`${c.lower},${c.upper}`);
  const topIndex = new Map<string, number[]>(); // body-top cell@layer → pieces
  pieces.forEach((pc, idx) => {
    const L = pc.shape.layer + pc.shape.h;
    for (const [x, z] of pc.shape.occupied) {
      const k = cellLayerKey(x, z, L);
      const l = topIndex.get(k);
      if (l) l.push(idx);
      else topIndex.set(k, [idx]);
    }
  });
  pieces.forEach((pc, idx) => {
    for (const [x, z] of pc.shape.occupied) {
      for (const lower of topIndex.get(cellLayerKey(x, z, pc.shape.layer)) ?? []) {
        if (lower !== idx) sitsOn.add(`${lower},${idx}`);
      }
    }
  });
  const nbu: Array<[number, number]> = [];
  for (const s of sitsOn) {
    const [lo, up] = s.split(",").map(Number);
    if (pieces[up].step < pieces[lo].step) nbu.push([lo, up]);
  }
  nbu.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [lo, up] of nbu) {
    errors.push({
      code: "not_bottom_up",
      message: `${refStr(pieces[up].ref)} (earlier step) sits on top of ${refStr(pieces[lo].ref)} (later step)`,
      placements: [pieces[lo].ref, pieces[up].ref],
    });
  }
  // (b) each step's lowest layer ≥ the previous step's lowest layer.
  let prevLowest = -Infinity;
  let prevStep = -1;
  steps.forEach((step, si) => {
    const layers = pieces.filter((p) => p.step === si).map((p) => p.placement.layer);
    if (!layers.length) return;
    const lowest = Math.min(...layers);
    if (lowest < prevLowest) {
      errors.push({
        code: "not_bottom_up",
        message: `step ${si + 1} starts at layer ${lowest}, below step ${prevStep + 1} (layer ${prevLowest})`,
        placements: pieces.filter((p) => p.step === si && p.placement.layer === lowest).map((p) => p.ref),
      });
    }
    prevLowest = lowest;
    prevStep = si;
  });

  // Rule 5: 1–4 pieces per step.
  steps.forEach((step, si) => {
    const n = (step ?? []).length;
    if (n < 1 || n > 4) {
      errors.push({
        code: "step_size",
        message: `step ${si + 1} has ${n} pieces (must be 1–4)`,
        placements: (step ?? []).map((_, pi) => [si, pi] as PlacementRef),
      });
    }
  });

  // Rule 6: every piece in step k > 1 sits on a piece from an earlier step.
  const supportedEarly = new Array(N).fill(false);
  for (const c of an.connections) if (pieces[c.lower].step < pieces[c.upper].step) supportedEarly[c.upper] = true;
  pieces.forEach((pc, idx) => {
    if (pc.step === 0 || supportedEarly[idx]) return;
    if (tableSupports && pc.placement.layer === 0) return;
    errors.push({
      code: "floating_step_piece",
      message: `${refStr(pc.ref)} (${pc.part.id}) does not sit on any piece from an earlier step`,
      placements: [pc.ref],
    });
  });

  // Rule 7: no piece held by exactly one stud unless its footprint is 1×1.
  pieces.forEach((pc, idx) => {
    const total = an.studsDown[idx] + an.studsUp[idx];
    if (total === 1 && !(pc.part.w === 1 && pc.part.d === 1)) {
      errors.push({
        code: "single_stud",
        message: `${refStr(pc.ref)} (${pc.part.id}) is held by a single stud`,
        placements: [pc.ref],
      });
    }
  });

  let bounds: CheckStats["bounds"] = null;
  let height = 0;
  for (const pc of pieces) {
    height = Math.max(height, pc.shape.layer + pc.shape.h);
    for (const [x, z] of pc.shape.occupied) {
      if (!bounds) bounds = { minX: x, maxX: x, minZ: z, maxZ: z };
      else {
        bounds.minX = Math.min(bounds.minX, x);
        bounds.maxX = Math.max(bounds.maxX, x);
        bounds.minZ = Math.min(bounds.minZ, z);
        bounds.maxZ = Math.max(bounds.maxZ, z);
      }
    }
  }
  const stats: CheckStats = {
    pieces: steps.reduce((s, st) => s + (st?.length ?? 0), 0),
    steps: steps.length,
    connections: an.connections.length,
    studConnections: an.connections.reduce((s, c) => s + c.studs, 0),
    components: sizes.size,
    heightPlates: height,
    bounds,
  };
  return { ok: errors.length === 0, errors, stats };
}
