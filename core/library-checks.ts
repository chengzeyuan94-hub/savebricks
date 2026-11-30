import { checkBoxCompartments } from "./generators/box-extension-check";
import { checkPlatformSeams } from "./generators/platform-check";
import targetClasses from "../catalog/classes-23.json";
import { analyse, checkModel, resolvePieces, type Analysis, type Piece } from "./checker";
import { cellKey, cellLayerKey } from "./geometry";
import type { BaseCandidate, BoxCandidate, LibraryCandidate, UtilityCandidate } from "./generators/types";
import type { Catalogue, CheckStats, PlacementRef } from "./types";

const targetParts = new Set(targetClasses.classes);
/** The 12 new moulds added in v10-G Phase A; at most 4 pieces of these per drawing. */
export const V10_NEW_MOULDS = new Set([
  "2412", "25269", "93273", "14769", "24866", "3659",
  "30367", "49668", "49307", "3942", "98138p07", "3005pe1",
]);
export const FIGURE_MIN_CLEARANCE_PLATES = 33; // 33 * 0.32 cm = 10.56 cm >= 10.5 cm

interface LibraryError {
  code: string;
  message: string;
  placements?: PlacementRef[];
}

function isAccent(piece: Piece): boolean {
  const { kind, h } = piece.part;
  return kind === "tile" || kind === "slope" || kind === "slope-inverted" || (kind === "round" && h === 1);
}

function occupiedVoxels(pieces: Piece[]): Map<string, Piece> {
  const voxels = new Map<string, Piece>();
  for (const piece of pieces) {
    const { occupied, layer, h } = piece.shape;
    for (const [x, z] of occupied) {
      for (let y = layer; y < layer + h; y++) voxels.set(cellLayerKey(x, z, y), piece);
    }
  }
  return voxels;
}

const positiveInteger = (n: number) => Number.isSafeInteger(n) && n > 0;

/** The wall course immediately above the floor must tie its plates into one assembly. */
function joinedFloor(analysis: Analysis, box: BoxCandidate): boolean {
  const floor = analysis.pieces.flatMap((p, i) => p.shape.layer === 0 ? [i] : []);
  if (!floor.length) return false;
  const wallPieces = new Set<number>();
  for (const [i, { shape }] of analysis.pieces.entries()) {
    if (shape.layer === 1 && shape.occupied.some(([x, z]) =>
      x < box.wallThickness || z < box.wallThickness || x >= box.width - box.wallThickness || z >= box.depth - box.wallThickness)) {
      wallPieces.add(i);
    }
  }
  const neighbours = new Map<number, number[]>();
  for (const { lower, upper } of analysis.connections) {
    if (analysis.pieces[lower].shape.layer !== 0 || !wallPieces.has(upper)) continue;
    for (const [from, to] of [[lower, upper], [upper, lower]]) {
      const adjacent = neighbours.get(from) ?? [];
      adjacent.push(to);
      neighbours.set(from, adjacent);
    }
  }
  const visited = new Set([floor[0]]);
  for (const i of visited) for (const j of neighbours.get(i) ?? []) visited.add(j);
  return floor.every(i => visited.has(i));
}

function checkBox(box: BoxCandidate, analysis: Analysis, errors: LibraryError[]): void {
  const { width, depth, layers, wallThickness: t } = box;
  if (![width, depth, layers, t].every(positiveInteger) || width <= 2 * t || depth <= 2 * t) {
    errors.push({ code: "empty_cavity", message: "外沿、层数与壁厚必须保留非空内腔" });
    return;
  }
  const pieces = analysis.pieces;
  const floor = pieces.filter(p => p.shape.layer === 0);
  const floorCells = new Set(floor.flatMap(p => p.shape.occupied.map(([x, z]) => cellKey(x, z))));
  if (!floor.length || pieces.some(p => p.step === 0 && p.shape.layer !== 0) || floor.some(p => p.step !== 0 || p.part.kind !== "plate" || p.part.h !== 1 ||
      p.shape.occupied.some(([x, z]) => x < 0 || x >= width || z < 0 || z >= depth)) ||
      floorCells.size !== width * depth) {
    errors.push({ code: "box_floor", message: "第 1 步的单层底板须铺满整个外沿" });
    return;
  }
  if (!joinedFloor(analysis, box)) errors.push({ code: "floor_seams", message: "第一层墙没有跨接底板接缝，将所有底板扣在一起" });
  const voxels = occupiedVoxels(pieces);
  if (box.compartments) checkBoxCompartments(box, voxels, errors);
  else checkSingleCavity(box, voxels, errors);
  for (const [i, piece] of pieces.entries()) {
    const { layer, occupied } = piece.shape;
    if (layer > 0 && occupied.length > 1 && analysis.studsDown[i] === 1 &&
        occupied.some(([x, z]) => !voxels.has(cellLayerKey(x, z, layer - 1)))) {
      errors.push({ code: "single_stud_overhang", message: "悬挑件在下方只有一颗凸点支撑", placements: [piece.ref] });
    }
  }
}

function checkSingleCavity(box: BoxCandidate, voxels: Map<string, Piece>, errors: LibraryError[]) {
  const { width, depth, layers, wallThickness: t, notch } = box;
  const top = 1 + 3 * layers;
  // Also bound traversal by real material: the front corners extend all the way to the rim.
  if (top > voxels.size || !voxels.has(cellLayerKey(0, 0, top - 1))) {
    errors.push({ code: "open_wall", message: "实测墙高未达到声明的层数" });
    return;
  }
  if (notch && !(Number.isSafeInteger(notch.x) && positiveInteger(notch.width) && notch.x >= t &&
      notch.x + notch.width <= width - t && notch.bottomLayer === top - 3 && notch.bottomLayer > 1)) {
    errors.push({ code: "open_wall", message: "取物凹口须位于前壁的顶层，两侧与下方须保留围壁" });
    return;
  }

  // Inner air is bounded at rim height: a full-height partition cannot connect via air above the box.
  type Voxel = [number, number, number];
  const air = new Map<string, Voxel>();
  let hasFloorAccess = false;
  let hasTopAccess = false;
  let wallGap = false;
  for (let x = 0; x < width; x++) for (let z = 0; z < depth; z++) {
    const inside = x >= t && x < width - t && z >= t && z < depth - t;
    for (let y = 1; y < top; y++) {
      const key = cellLayerKey(x, z, y);
      const solid = voxels.get(key);
      if (inside && !solid) {
        air.set(key, [x, z, y]);
        if (y === 1) hasFloorAccess = true;
        if (y === top - 1 && !voxels.has(cellLayerKey(x, z, top))) hasTopAccess = true;
      } else if (!inside) {
        const inNotch = notch && x >= notch.x && x < notch.x + notch.width && z < t && y >= notch.bottomLayer;
        // The catalogue voxel envelope overestimates a slope or a round plate. Only count a
        // rectangular body as a closed wall cell. Accents may sit outside the retaining wall.
        if (!inNotch && !(solid && targetParts.has(solid.part.id))) wallGap = true;
      }
    }
  }
  if (wallGap) errors.push({ code: "open_wall", message: "底板至盒口之间有未闭合的围壁" });
  if (!air.size || !hasFloorAccess || !hasTopAccess) {
    errors.push({ code: "empty_cavity", message: "需要从开口到达底板的可用内腔" });
  } else {
    const [first] = air.values();
    const queue: Voxel[] = [first];
    air.delete(cellLayerKey(...first));
    const directions: Voxel[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (let i = 0; i < queue.length; i++) {
      const [x, z, y] = queue[i];
      for (const [dx, dz, dy] of directions) {
        const key = cellLayerKey(x + dx, z + dz, y + dy);
        const next = air.get(key);
        if (next) { air.delete(key); queue.push(next); }
      }
    }
    if (air.size) errors.push({ code: "disconnected_cavity", message: "内腔在盒口以下分成互不相通的空间" });
  }
}

/** Measure the unobstructed studs on the platform. A rail, tile or overhanging ornament
 * removes a cell from the standing area even when the plate beneath it still has a stud. */
function checkStandingArea(base: BaseCandidate, pieces: Piece[], voxels: Map<string, Piece>, errors: LibraryError[]) {
  const back = base.depth - base.wallDepth;
  const highest = new Map<string, number>();
  for (const { shape } of pieces) {
    for (const [x, z] of shape.occupied) {
      const key = cellKey(x, z);
      highest.set(key, Math.max(highest.get(key) ?? 0, shape.layer + shape.h));
    }
  }
  type Stud = [number, number, number];
  const deck = new Map<string, Stud>();
  const floorAir = new Map<string, Stud>();
  const surfaces = pieces.filter(p => p.shape.layer === 0 ||
    p.placement.region === "deck-bridge" || p.placement.region === "display-deck");
  for (const piece of surfaces) {
    const level = piece.shape.layer + piece.shape.h;
    for (const [x, z] of piece.shape.top) {
      if (z >= back) continue;
      const key = cellLayerKey(x, z, level);
      if (!voxels.has(key)) floorAir.set(key, [x, z, level]);
      if (highest.get(cellKey(x, z)) === level) deck.set(key, [x, z, level]);
    }
  }
  function clear(x: number, z: number, level: number, w: number, d: number, enclosed?: Set<string>): boolean {
    if (w * d > deck.size) return false;
    for (let col = x; col < x + w; col++) for (let row = z; row < z + d; row++) {
      const key = cellLayerKey(col, row, level);
      if (!deck.has(key) || (enclosed && !enclosed.has(key))) return false;
    }
    return true;
  }
  const starts = [...deck.values()];
  const validCount = base.size === "A" ? base.figures === 1 : [2, 3].includes(base.figures);
  if (!validCount || !starts.some(([x, z, level]) => clear(x, z, level, base.figures * 4, 1))) {
    errors.push({ code: "figure_space", message: "每个人仔须在同一排获得四凸点宽的连续、同高、无遮挡平台" });
  }
  if (!base.figureFootprintCm) return;
  const toStuds = (cm: number) => {
    const studs = Math.round(cm / 0.8);
    return positiveInteger(studs) && Math.abs(cm - studs * 0.8) < 1e-8 ? studs : 0;
  };
  const w = toStuds(base.figureFootprintCm.width), d = toStuds(base.figureFootprintCm.depth);
  if (base.rimmedPlatform === false) {
    if (!w || !d || !starts.some(([x, z, level]) => clear(x, z, level, w, d))) {
      errors.push({ code: "figure_footprint", message: "标称平台净面须与无遮挡的同高站立区域相符" });
    }
    return;
  }
  // Follow the air immediately above the deck to find areas bounded on all sides by a
  // raised rim. A flower can overhang a rimmed tray and reduce its usable rectangle.
  const enclosed = new Set<string>();
  const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [key, first] of floorAir) {
    const component = [first];
    floorAir.delete(key);
    let leaks = false;
    const visited = new Set([key]);
    for (let i = 0; i < component.length; i++) {
      const [x, z, level] = component[i];
      for (const [dx, dz] of directions) {
        const neighbour = cellLayerKey(x + dx, z + dz, level);
        if (visited.has(neighbour)) continue;
        const air = floorAir.get(neighbour);
        if (air) {
          visited.add(neighbour);
          component.push(air);
          floorAir.delete(neighbour);
        } else {
          const rim = voxels.get(neighbour);
          if (!rim || !targetParts.has(rim.part.id)) leaks = true;
        }
      }
    }
    if (!leaks) for (const cell of visited) enclosed.add(cell);
  }
  if (!w || !d || !starts.some(([x, z, level]) => clear(x, z, level, w, d, enclosed))) {
    errors.push({ code: "figure_footprint", message: "盲盒标称底面须与四周有围边、平台同高且无遮挡的实测净空相符" });
  }
}

function toStudsExact(cm: number): number {
  const studs = Math.round(cm / 0.8);
  return positiveInteger(studs) && Math.abs(cm - studs * 0.8) < 1e-8 ? studs : 0;
}

/** Validate flat tiled standing rectangle, 4-sided raised rim, and >= 10.5 cm (33 plates) clearance. */
function checkFigureStandingDeck(
  footprint: { width: number; depth: number } | undefined,
  clearanceCm: number | undefined,
  tier: "medium" | "large",
  deckTileLayer: number,
  minClearancePlates: number,
  pieces: Piece[],
  voxels: Map<string, Piece>,
  errors: LibraryError[],
): void {
  const minW = tier === "large" ? 10 : 8;
  const minD = tier === "large" ? 8 : 6;
  const w = footprint ? toStudsExact(footprint.width) : 0;
  const d = footprint ? toStudsExact(footprint.depth) : 0;
  if (!w || !d || w < minW || d < minD) {
    errors.push({ code: "figure_footprint", message: `手办档可站立净面至少需 ${minW}×${minD} 凸点` });
    return;
  }
  if (!clearanceCm || clearanceCm < 10.5 || minClearancePlates < FIGURE_MIN_CLEARANCE_PLATES) {
    errors.push({ code: "figure_clearance", message: "手办档站立面上方净空须至少 10.5 厘米（33 板层）" });
    return;
  }
  const tileTop = deckTileLayer + 1;
  // Collect cells topped by a flat studless tile at deckTileLayer.
  const flatTiles = new Set<string>();
  for (const piece of pieces) {
    if (piece.shape.layer === deckTileLayer && piece.shape.h === 1 && piece.part.top.length === 0) {
      for (const [x, z] of piece.shape.occupied) flatTiles.add(cellKey(x, z));
    }
  }
  const highest = new Map<string, number>();
  for (const { shape } of pieces) {
    for (const [x, z] of shape.occupied) {
      const k = cellKey(x, z);
      highest.set(k, Math.max(highest.get(k) ?? 0, shape.layer + shape.h));
    }
  }
  // Find a w x d rectangle of flat tiles surrounded on all 4 sides by a raised rim (>= tileTop + 1)
  // and completely unobstructed for at least minClearancePlates above tileTop.
  let found = false;
  const xs = [...new Set(pieces.flatMap(p => p.shape.occupied.map(([x]) => x)))].sort((a, b) => a - b);
  const zs = [...new Set(pieces.flatMap(p => p.shape.occupied.map(([, z]) => z)))].sort((a, b) => a - b);
  for (const sx of xs) for (const sz of zs) {
    if (found) break;
    let tilesOk = true;
    for (let x = sx; x < sx + w && tilesOk; x++) {
      for (let z = sz; z < sz + d && tilesOk; z++) {
        if (!flatTiles.has(cellKey(x, z))) tilesOk = false;
        // Must have no voxel in [tileTop, tileTop + minClearancePlates)
        for (let y = tileTop; y < tileTop + minClearancePlates && tilesOk; y++) {
          if (voxels.has(cellLayerKey(x, z, y))) tilesOk = false;
        }
      }
    }
    if (!tilesOk) continue;
    // Check 4-sided raised rim (immediately adjacent cells must rise >= tileTop + 1, i.e. occupied at layer tileTop)
    let rimOk = true;
    for (let x = sx; x < sx + w && rimOk; x++) {
      if (!voxels.has(cellLayerKey(x, sz - 1, tileTop)) || !voxels.has(cellLayerKey(x, sz + d, tileTop))) rimOk = false;
    }
    for (let z = sz; z < sz + d && rimOk; z++) {
      if (!voxels.has(cellLayerKey(sx - 1, z, tileTop)) || !voxels.has(cellLayerKey(sx + w, z, tileTop))) rimOk = false;
    }
    if (rimOk) found = true;
  }
  if (!found) {
    errors.push({ code: "figure_flat_tile", message: `未找到 ${w}×${d} 凸点连续光面板平铺、四周有矮边防滑且上方净空 ≥${minClearancePlates} 板层的手办站立面` });
  }
}

/** Structural checks for heavy blind-box figure fridge stands (corbel braces, dual plate support,
 *  multi-point wall-platform bond, enlarged >=4x6 stud magnet face, flat tiled rimmed deck). */
function checkFigureFridgeBase(base: BaseCandidate, analysis: Analysis, errors: LibraryError[]): void {
  const { magnet, wallDepth, width, depth } = base;
  const pieces = analysis.pieces;
  const voxels = occupiedVoxels(pieces);
  const platformLayer = base.platformLayer ?? 0;
  const backStart = depth - wallDepth;

  const outsideBounds = pieces.some(p => p.shape.occupied.some(([x, z]) => x < 0 || x >= width || z < 0 || z >= depth));
  if (outsideBounds || !positiveInteger(wallDepth) || backStart <= 0) {
    errors.push({ code: "platform_bounds", message: "手办冰箱贴底座结构须位于标称尺寸内" });
  }

  // 1. Flat tiled deck + 4-sided raised rim + >= 33 plates clearance
  const tier = base.size === "figure-large" ? "large" : "medium";
  checkFigureStandingDeck(
    base.figureFootprintCm, base.figureClearanceCm, tier,
    platformLayer + 1, FIGURE_MIN_CLEARANCE_PLATES, pieces, voxels, errors,
  );

  // 2. Diagonal / corbel brace existence below the cantilevered platform
  const braces = pieces.filter(p =>
    p.shape.layer < platformLayer &&
    p.shape.occupied.some(([, z]) => z < backStart) &&
    (p.part.kind === "slope-inverted" || p.part.kind === "brick" || p.part.kind === "plate"),
  );
  const hasInvertedOrCorbel = braces.some(p => p.part.kind === "slope-inverted") ||
    new Set(braces.map(p => p.shape.layer)).size >= 2;
  if (braces.length < 2 || !hasInvertedOrCorbel) {
    errors.push({ code: "corbel_brace", message: "手办冰箱贴底座平台下方须有反斜坡或逐层收进的砖斜撑" });
  }

  // 3. Every platform floor plate must be gripped from below by at least 2 distinct pieces
  const deckPlates = pieces
    .map((piece, idx) => ({ piece, idx }))
    .filter(({ piece }) => piece.shape.layer === platformLayer && piece.shape.occupied.some(([, z]) => z < backStart));
  if (!deckPlates.length) {
    errors.push({ code: "plate_dual_support", message: "未找到位于平台层的承托底板" });
  } else {
    for (const { piece, idx } of deckPlates) {
      const supporters = new Set(analysis.connections.filter(c => c.upper === idx).map(c => c.lower));
      if (supporters.size < 2) {
        errors.push({
          code: "plate_dual_support",
          message: "手办冰箱贴底座的每块平台板下方须至少被两个不同零件咬住",
          placements: [piece.ref],
        });
      }
    }
  }

  // 4. Back wall <-> platform connection must not be single-point: >=2 bridging pieces across z=backStart-1/backStart
  const bridges = pieces.filter(p =>
    p.shape.occupied.some(([, z]) => z < backStart) &&
    p.shape.occupied.some(([, z]) => z >= backStart),
  );
  const bridgeCols = new Set(bridges.flatMap(p => p.shape.occupied.filter(([, z]) => z >= backStart).map(([x]) => x)));
  if (bridges.length < 2 || bridgeCols.size < 4) {
    errors.push({ code: "wall_platform_bond", message: "背墙与平台的连接须由至少两个零件跨接并覆盖至少 4 列，不能单点连接" });
  }

  // 5. Enlarged continuous flat magnet face: >= 4x6 studs (4 cols x 15 plates OR 6 cols x 10 plates)
  const { x, layer, widthStuds: w, heightPlates: h } = magnet;
  const faceSizeOK = (w >= 4 && h >= 15) || (w >= 6 && h >= 10);
  const protrudesBehind = pieces.some(p => p.shape.occupied.some(([, z]) => z >= depth));
  if (magnet.face !== "maxZ" || protrudesBehind || ![w, h].every(positiveInteger) ||
      !Number.isSafeInteger(x) || !Number.isSafeInteger(layer) || x < 0 || layer < 0 || x + w > width ||
      !faceSizeOK) {
    errors.push({ code: "magnet_surface", message: "手办档冰箱贴背墙磁贴区域须为至少 4×6 凸点的连续外侧平整面" });
    return;
  }
  for (let col = x; col < x + w; col++) for (let y = layer; y < layer + h; y++) {
    const face = voxels.get(cellLayerKey(col, depth - 1, y));
    if (!face || !["brick", "plate"].includes(face.part.kind)) {
      errors.push({ code: "magnet_surface", message: `背墙磁贴区域在 x=${col}、板层=${y} 缺少平整侧面` });
      return;
    }
    for (let z = backStart; z < depth - 1; z++) if (!voxels.has(cellLayerKey(col, z, y))) {
      errors.push({ code: "platform_projection", message: "磁贴区域的背墙实际厚度小于声明厚度" });
      return;
    }
  }
}

function checkBase(base: BaseCandidate, analysis: Analysis, errors: LibraryError[]): void {
  if (base.size === "figure-medium" || base.size === "figure-large") {
    checkFigureFridgeBase(base, analysis, errors);
    return;
  }
  const pieces = analysis.pieces;
  const { magnet, wallDepth, width, depth } = base;
  const ground = pieces.filter(p => p.shape.layer === 0);
  const floor = ground.flatMap(p => p.shape.occupied);
  const floorX = floor.map(([x]) => x), floorZ = floor.map(([, z]) => z);
  const outsideDeck = pieces.some(p => p.shape.occupied.some(([x, z]) => x < 0 || x >= width || z < 0 || z >= depth));
  if (!floor.length || Math.min(...floorX) !== 0 || Math.max(...floorX) + 1 !== width ||
      Math.min(...floorZ) !== 0 || Math.max(...floorZ) + 1 !== depth || outsideDeck) {
    errors.push({ code: "platform_bounds", message: "底座标称外沿须与底板实际坐标范围一致，所有结构须在外沿内" });
  }
  const front = Math.min(...pieces.flatMap(p => p.shape.occupied.map(([, z]) => z)));
  const projection = depth - wallDepth - front;
  if (!positiveInteger(wallDepth) || !positiveInteger(projection) || projection > 4) {
    errors.push({ code: "platform_projection", message: "平台相对背墙内面的实际伸出长度须在 1–4 凸点之间" });
  }
  const voxels = occupiedVoxels(pieces);
  checkStandingArea(base, pieces, voxels, errors);
  errors.push(...checkPlatformSeams(pieces));
  // Horizontal pitch is 20 LDU; vertical layers are just 8 LDU. A 3×2 stud rectangle
  // therefore requires 3 columns and 5 plate layers; rotated, it requires 2 columns and 8 layers.
  const { x, layer, widthStuds: w, heightPlates: h } = magnet;
  const faceSizeOK = (w >= 3 && h >= 5) || (w >= 2 && h >= 8);
  const protrudesBehind = pieces.some(p => p.shape.occupied.some(([, z]) => z >= depth));
  if (magnet.face !== "maxZ" || protrudesBehind || ![w, h].every(positiveInteger) ||
      !Number.isSafeInteger(x) || !Number.isSafeInteger(layer) || x < 0 || layer < 1 || x + w > width ||
      !faceSizeOK || !positiveInteger(wallDepth) || w * h * wallDepth > voxels.size) {
    errors.push({ code: "magnet_surface", message: "标注的背墙磁贴区域需为至少 2×3 凸点的连续外侧平整面" });
    return;
  }
  for (let col = x; col < x + w; col++) for (let y = layer; y < layer + h; y++) {
    const face = voxels.get(cellLayerKey(col, depth - 1, y));
    if (!face || !targetParts.has(face.part.id)) {
      errors.push({ code: "magnet_surface", message: `背墙磁贴区域在 x=${col}、板层=${y} 缺少平整侧面` });
      return;
    }
    // Overstating the wall thickness must not hide excessive platform projection.
    for (let z = depth - wallDepth; z < depth - 1; z++) if (!voxels.has(cellLayerKey(col, z, y))) {
      errors.push({ code: "platform_projection", message: "磁贴区域的背墙实际厚度小于声明厚度" });
      return;
    }
  }
}

/** Run the original seven rules as well as independent checks on the assembled geometry. */
export function checkLibraryCandidate(candidate: LibraryCandidate, catalogue: Catalogue): {
  ok: boolean; errors: LibraryError[]; stats: CheckStats;
} {
  const { errors: original, stats } = checkModel(candidate.model, catalogue);
  const errors: LibraryError[] = [...original];
  const pieces = resolvePieces(candidate.model, catalogue);
  if (!pieces.length) errors.push({ code: "empty_model", message: "图纸需要至少一件零件" });
  const isFigureBase = candidate.category === "base" &&
    (candidate.size === "figure-medium" || candidate.size === "figure-large");
  const figureCap = candidate.size === "figure-large" ? 40 : 30;
  const isDesktopFigureStand = candidate.category === "display" && Boolean((candidate as UtilityCandidate).figureStand);
  const desktopFigureCap = isDesktopFigureStand
    ? ((candidate as UtilityCandidate).figureStand!.tier === "large"
      ? ((candidate as UtilityCandidate).figureStand!.tallBackdrop ? 50 : 40)
      : ((candidate as UtilityCandidate).figureStand!.tallBackdrop ? 40 : 30))
    : candidate.maxPieces;
  const limit = candidate.category === "base"
    ? (isFigureBase ? Math.min(candidate.maxPieces, figureCap) : Math.min(candidate.maxPieces, 20))
    : (isDesktopFigureStand ? Math.min(candidate.maxPieces, desktopFigureCap) : candidate.maxPieces);
  if (!positiveInteger(limit) || stats.pieces > limit) {
    errors.push({ code: "piece_limit", message: `图纸共 ${stats.pieces} 件，件数上限为 ${limit}` });
  }
  if (candidate.series === "F") {
    const newMouldRefs = pieces.filter(p => V10_NEW_MOULDS.has(p.part.id)).map(p => p.ref);
    if (newMouldRefs.length > 4) {
      errors.push({ code: "new_mould_limit", message: `新模具零件共 ${newMouldRefs.length} 件，每张图纸最多 4 件`, placements: newMouldRefs });
    }
  } else {
    const accents: PlacementRef[] = [];
    for (const piece of pieces) {
      if (targetParts.has(piece.part.id)) continue;
      if (!candidate.series && isAccent(piece)) accents.push(piece.ref);
      else errors.push({ code: "library_part", message: `${piece.part.id} 不在附录 C 或允许的点缀件范围内`, placements: [piece.ref] });
    }
    if (accents.length > 3) errors.push({ code: "accent_limit", message: `目录点缀件共 ${accents.length} 件，最多 3 件`, placements: accents });
  }
  const analysis = analyse(pieces);
  if (candidate.category === "box") checkBox(candidate, analysis, errors);
  else if (candidate.category === "base") checkBase(candidate, analysis, errors);
  else if (candidate.category === "display" && (candidate as UtilityCandidate).figureStand) {
    const fs = (candidate as UtilityCandidate).figureStand!;
    checkFigureStandingDeck(
      (candidate as UtilityCandidate).figureFootprintCm,
      (candidate as UtilityCandidate).figureClearanceCm,
      fs.tier, fs.deckTileLayer, fs.minClearancePlates, pieces, occupiedVoxels(pieces), errors,
    );
    if (fs.tallBackdrop) {
      const topPlate = Math.max(...pieces.map(p => p.placement.layer + p.part.h));
      const backdropPlates = topPlate - (fs.deckTileLayer + 1);
      if (backdropPlates < 19) {
        errors.push({ code: "figure_backdrop_height", message: `带高背景手办底座背景净高需 ≥6.0 厘米（19 板层），当前仅 ${backdropPlates} 板层` });
      }
    }
  }
  return { ok: !errors.length, errors, stats };
}
