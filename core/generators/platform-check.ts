// Fridge shelves project towards -Z. A back-wall joint alone leaves the front lip free to splay.
import type { Piece } from "../checker";
import { cellKey, cellLayerKey } from "../geometry";
import type { PlacementRef } from "../types";

export function checkPlatformSeams(pieces: Piece[]): { code: string; message: string; placements: PlacementRef[] }[] {
  const floor = pieces.filter(piece => piece.shape.layer === 0);
  const owners = new Map<string, number>();
  const studs = new Map<string, number>();
  let front = Infinity;
  for (const [i, piece] of floor.entries()) {
    for (const [x, z] of piece.shape.occupied) {
      owners.set(cellKey(x, z), i);
      front = Math.min(front, z);
    }
    for (const [x, z] of piece.shape.top) studs.set(cellLayerKey(x, z, piece.shape.h), i);
  }
  const pair = (a: number, b: number) => a < b ? `${a},${b}` : `${b},${a}`;
  const seams = new Map<string, [number, number]>();
  const neighbours = [[1, 0], [0, 1]];
  for (const [i, piece] of floor.entries()) {
    for (const [x, z] of piece.shape.occupied) for (const [dx, dz] of neighbours) {
      const j = owners.get(cellKey(x + dx, z + dz));
      if (j !== undefined && i !== j) seams.set(pair(i, j), [i, j]);
    }
  }

  // The same upper piece needs an engaged socket on each side of the seam, with both stud
  // centres inside the front two rows. An overlapping outline or two different upper pieces do not tie it.
  for (const { shape } of pieces) {
    if (shape.layer === 0) continue;
    const contacts = new Map<string, number>();
    for (const [x, z] of shape.bottom) {
      if (z >= front + 2) continue;
      const ground = studs.get(cellLayerKey(x, z, shape.layer));
      if (ground !== undefined) contacts.set(cellKey(x, z), ground);
    }
    for (const [x, z] of shape.bottom) {
      const i = contacts.get(cellKey(x, z));
      if (i === undefined) continue;
      for (const [dx, dz] of neighbours) {
        const j = contacts.get(cellKey(x + dx, z + dz));
        if (j !== undefined && i !== j) seams.delete(pair(i, j));
      }
    }
  }
  return [...seams.values()].map(([a, b]) => ({
    code: "platform_front_seam", message: "相邻底板的接缝须在平台前两排由同一件上层零件跨接",
    placements: [floor[a].ref, floor[b].ref],
  }));
}
