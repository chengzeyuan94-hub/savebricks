// Grid geometry per docs/SPEC.md "Coordinates". No DOM, no Node APIs.
import type { Cell, PartDef, Placement, Rot } from "./types";

export const ROTS: Rot[] = [0, 90, 180, 270];

/** Row-major LDraw rotation matrices (a b c d e f g h i) for each rot. */
export const ROT_MATRIX: Record<Rot, readonly number[]> = {
  0: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  90: [0, 0, -1, 0, 1, 0, 1, 0, 0],
  180: [-1, 0, 0, 0, 1, 0, 0, 0, -1],
  270: [0, 0, 1, 0, 1, 0, -1, 0, 0],
};

export function isRot(r: unknown): r is Rot {
  return r === 0 || r === 90 || r === 180 || r === 270;
}

/** Rotated footprint size [W', D'] for a part of local size w × d. */
export function rotatedSize(w: number, d: number, rot: Rot): [number, number] {
  return rot === 90 || rot === 270 ? [d, w] : [w, d];
}

/** Map a local footprint cell (i, j) to the rotated footprint cell (spec table). */
export function rotateCell(i: number, j: number, w: number, d: number, rot: Rot): Cell {
  switch (rot) {
    case 0:
      return [i, j];
    case 90:
      return [d - 1 - j, i];
    case 180:
      return [w - 1 - i, d - 1 - j];
    case 270:
      return [j, w - 1 - i];
  }
}

export function rotateCells(cells: Cell[], w: number, d: number, rot: Rot): Cell[] {
  return cells.map(([i, j]) => rotateCell(i, j, w, d, rot));
}

/** World grid cells of a part placement (rotated footprint translated to (x, z)). */
export function worldCells(cells: Cell[], part: PartDef, p: Pick<Placement, "x" | "z" | "rot">): Cell[] {
  return cells.map(([i, j]) => {
    const [a, b] = rotateCell(i, j, part.w, part.d, p.rot);
    return [p.x + a, p.z + b];
  });
}

export interface WorldShape {
  /** occupied cells, body layers [layer, layer + h) */
  occupied: Cell[];
  /** stud cells on top, at layer layer + h */
  top: Cell[];
  /** socket cells at the bottom, at layer `layer` */
  bottom: Cell[];
  layer: number;
  h: number;
  /** rotated footprint */
  W: number;
  D: number;
}

export function worldShape(part: PartDef, p: Placement): WorldShape {
  const [W, D] = rotatedSize(part.w, part.d, p.rot);
  return {
    occupied: worldCells(part.cells, part, p),
    top: worldCells(part.top, part, p),
    bottom: worldCells(part.bottom, part, p),
    layer: p.layer,
    h: part.h,
    W,
    D,
  };
}

export type Vec3 = [number, number, number];

export function mulMat(m: readonly number[], v: Vec3): Vec3 {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

/** Part-local body bottom-centre C = (minX + 10w, topY + 8h, minZ + 10d). */
export function localBottomCentre(part: PartDef): Vec3 {
  return [part.bbox.minX + 10 * part.w, part.bbox.topY + 8 * part.h, part.bbox.minZ + 10 * part.d];
}

/** World body bottom-centre B = (20(x + W'/2), -8·layer, 20(z + D'/2)). */
export function worldBottomCentre(part: PartDef, p: Placement): Vec3 {
  const [W, D] = rotatedSize(part.w, part.d, p.rot);
  return [20 * (p.x + W / 2), -8 * p.layer, 20 * (p.z + D / 2)];
}

/** LDraw position and matrix for a placement: p = B − M·C. */
export function ldrawTransform(part: PartDef, p: Placement): { pos: Vec3; matrix: readonly number[] } {
  const M = ROT_MATRIX[p.rot];
  const B = worldBottomCentre(part, p);
  const MC = mulMat(M, localBottomCentre(part));
  return { pos: [B[0] - MC[0], B[1] - MC[1], B[2] - MC[2]], matrix: M };
}

/** Apply a placement transform to a part-local LDraw point. */
export function toWorld(part: PartDef, p: Placement, local: Vec3): Vec3 {
  const { pos, matrix } = ldrawTransform(part, p);
  const r = mulMat(matrix, local);
  return [r[0] + pos[0], r[1] + pos[1], r[2] + pos[2]];
}

export const cellKey = (x: number, z: number): string => `${x},${z}`;
/** Key for a cell at a layer. */
export const cellLayerKey = (x: number, z: number, layer: number): string => `${x},${z},${layer}`;

/** True when every footprint cell is occupied and carries a stud on top and a socket below. */
export function isFullRect(part: PartDef): boolean {
  const n = part.w * part.d;
  return part.cells.length === n && part.top.length === n && part.bottom.length === n;
}
