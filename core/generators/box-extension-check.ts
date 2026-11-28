import { cellKey, cellLayerKey, isFullRect } from "../geometry";
import type { Piece } from "../checker";
import type { BoxCandidate } from "./types";

/** Multi-cell boxes intentionally enclose separate openings. Check every opening against the
 * assembled solids, including its open top and the rim of a shorter neighbour. Common floor,
 * seams, connection and cantilever checks still run in library-checks.ts. */
export function checkBoxCompartments(box: BoxCandidate, voxels: Map<string, Piece>,
  errors: { code: string; message: string }[]): void {
  const cells = box.compartments;
  const fail = (message: string) => errors.push({ code: "box_compartments", message });
  if (!cells || cells.length < 2 || box.wallThickness !== 1 ||
      Math.max(...cells.map(c => c.layers)) !== box.layers || box.layers * 3 > voxels.size) {
    fail("多格盒须声明独立格子及实测最高围壁");
    return;
  }
  const wallTops = new Map<string, number>();
  const openings = new Set<string>();
  for (const c of cells) {
    if (![c.x, c.z, c.width, c.depth, c.layers].every(n => Number.isSafeInteger(n) && n > 0) ||
        c.x + c.width >= box.width || c.z + c.depth >= box.depth) {
      fail("格子的内壁尺寸或位置超出底板");
      return;
    }
    const right = c.x + c.width, back = c.z + c.depth;
    for (let x = c.x - 1; x <= right; x++) for (let z = c.z - 1; z <= back; z++) {
      const key = cellKey(x, z);
      if (x === c.x - 1 || x === right || z === c.z - 1 || z === back) {
        wallTops.set(key, Math.max(wallTops.get(key) ?? 0, 1 + c.layers * 3));
      } else {
        if (openings.has(key)) { fail("格子的内腔互相重叠"); return; }
        openings.add(key);
      }
    }
  }
  if (openings.size + wallTops.size !== box.width * box.depth || [...openings].some(key => wallTops.has(key))) {
    fail("底板必须完全分配给各格的围壁或内腔");
    return;
  }
  for (const [xy, top] of wallTops) {
    const [x, z] = xy.split(",").map(Number);
    for (let layer = 1; layer < top; layer++) {
      const owner = voxels.get(cellLayerKey(x, z, layer));
      if (!owner || !isFullRect(owner.part)) { fail("某格的底板至盒沿之间有缺口"); return; }
    }
  }
  for (const piece of new Set(voxels.values())) {
    if (!piece.shape.layer) continue;
    if (piece.shape.occupied.some(([x, z]) => piece.shape.layer + piece.shape.h > (wallTops.get(cellKey(x, z)) ?? 0))) {
      fail("零件占据了格内净空、封住盒口或伸出标注的围壁");
      return;
    }
  }
}
