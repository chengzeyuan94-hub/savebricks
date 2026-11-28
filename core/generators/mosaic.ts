// Two-course pixel pictures. The text pattern is supplied by the caller, so a browser can use
// the generator without a filesystem. Coordinates in a pattern start at the picture's top left.
import { TILER_PLATES } from "../tiler";
import type { Catalogue, Placement, Rot } from "../types";
import type { UtilityCandidate } from "./types";

export interface PixelPattern {
  id: string;
  name: string;
  /** Preserve the published ID if a revised icon changes width. */
  publishedId?: string;
  rows: string[];
  palette: Record<string, number>;
}
export type MosaicFloor = "panels" | "strips";

interface Tile {
  part: string;
  x: number;
  z: number;
  w: number;
  d: number;
  rot: Rot;
  colour: number;
  mask: bigint;
  panels: number[];
}

type Panel = [number, number, number, number];

function floorPanels(width: number, depth: number, layout: MosaicFloor, rotate: boolean): Panel[] {
  const eightSquare: Panel[] = [[0, 0, 4, 6], [4, 0, 4, 6], [0, 6, 8, 2]];
  if (width > 8) {
    // A 9- or 10-wide badge fits on the same three-panel centre plus a 1×8 or 2×8 extension.
    const centre = layout === "panels" ? eightSquare : eightSquare.map(([x,z,w,d]): Panel => [z,x,d,w]);
    const panels: Panel[] = [...centre, [8, 0, width - 8, 8]];
    return rotate ? panels.map(([x,z,w,d]) => [width - x - w, z, w, d]) : panels;
  }
  const w = rotate ? depth : width, d = rotate ? width : depth;
  let panels: Panel[];
  if (layout === "strips") panels = Array.from({ length: d / 2 }, (_, i) => [0, i * 2, w, 2]);
  else if (w === 6) panels = [[0, 0, 6, 4], [0, 4, 6, d - 4]];
  else if (d === 6) panels = [[0, 0, 4, 6], [4, 0, 4, 6]];
  else panels = eightSquare;
  return rotate ? panels.map(([x,z,w,d]) => [z,x,d,w]) : panels;
}

function ground(width: number, depth: number, layout: MosaicFloor, rotate: boolean, catalogue: Catalogue, colour: number) {
  const owners = new Array<number>(width * depth);
  const pieces: Placement[] = [];
  floorPanels(width, depth, layout, rotate).forEach(([x, z, w, d], i) => {
    const part = catalogue.partList.find(p => TILER_PLATES.includes(p.id) &&
      ((p.w === w && p.d === d) || (p.w === d && p.d === w)));
    if (!part) throw new RangeError(`目录缺少 ${w}×${d} 底板`);
    for (let row = z; row < z + d; row++) for (let col = x; col < x + w; col++) owners[row * width + col] = i;
    pieces.push({ part: part.id, x, z, rot: part.w === w ? 0 : 90, layer: 0, colour, region: "backing" });
  });
  return { pieces, owners };
}

function matchingTiles(colours: number[], owners: number[], width: number, depth: number, catalogue: Catalogue): Tile[] {
  const choices: Tile[] = [];
  for (const part of catalogue.partList) {
    if (!TILER_PLATES.includes(part.id)) continue;
    const rotations: Rot[] = part.w === part.d ? [0] : [0, 90];
    for (const rot of rotations) {
      const [w, d] = rot ? [part.d, part.w] : [part.w, part.d];
      for (let z = 0; z <= depth - d; z++) for (let x = 0; x <= width - w; x++) {
        const colour = colours[z * width + x];
        let mask = 0n;
        const panels = new Set<number>();
        let matches = true;
        for (let row = z; matches && row < z + d; row++) for (let col = x; col < x + w; col++) {
          const index = row * width + col;
          if (colours[index] !== colour) { matches = false; break; }
          mask |= 1n << BigInt(index);
          panels.add(owners[index]);
        }
        if (matches) choices.push({ part: part.id, x, z, w, d, rot, colour, mask, panels: [...panels] });
      }
    }
  }
  return choices;
}

function cover(tiles: Tile[], panels: number, area: number, joinFirst: boolean): Placement[] | undefined {
  // There are at most four floor panels. Joining their component labels as we lay the picture
  // lets a long same-colour plate do double duty as a seam strap.
  const component = Array.from({ length: panels }, (_, i) => i);
  let occupied = 0n;
  const full = (1n << BigInt(area)) - 1n;
  const pieces: Placement[] = [];
  while (occupied !== full) {
    let best: Tile | undefined;
    let bestScore = -1;
    for (const tile of tiles) {
      if (tile.mask & occupied) continue;
      const joins = new Set(tile.panels.map(i => component[i])).size - 1;
      const area = tile.w * tile.d;
      const score = joinFirst ? joins * 100 + area : area * 10 + joins;
      if (score > bestScore) { bestScore = score; best = tile; }
    }
    if (!best) return undefined;
    const connected = new Set(best.panels.map(i => component[i]));
    const first = component[best.panels[0]];
    for (let i = 0; i < component.length; i++) if (connected.has(component[i])) component[i] = first;
    occupied |= best.mask;
    pieces.push({ part: best.part, x: best.x, z: best.z, rot: best.rot, colour: best.colour, layer: 1, region: "picture" });
  }
  return component.every(c => c === component[0]) ? pieces : undefined;
}

function tilePicture(colours: number[], width: number, depth: number, layout: MosaicFloor, catalogue: Catalogue, backing: number) {
  let best: Placement[][] | undefined;
  let fewest = Infinity;
  for (const rotate of [false, true]) {
    const floor = ground(width, depth, layout, rotate, catalogue, backing);
    const tiles = matchingTiles(colours, floor.owners, width, depth, catalogue);
    for (const joinFirst of [false, true]) {
      const picture = cover(tiles, floor.pieces.length, width * depth, joinFirst);
      if (!picture || picture.length >= fewest) continue;
      fewest = picture.length;
      best = [floor.pieces];
      for (let i = 0; i < picture.length; i += 4) best.push(picture.slice(i, i + 4));
    }
  }
  if (!best) throw new RangeError("当前底板没有可由同色像素跨接的接缝");
  return best;
}

export function generateMosaic(pattern: PixelPattern, layout: MosaicFloor, catalogue: Catalogue): UtilityCandidate {
  const width = pattern.rows[0]?.length ?? 0, depth = pattern.rows.length;
  const supported = ([6, 8].includes(width) && [6, 8].includes(depth)) || ([9, 10].includes(width) && depth === 8);
  if (!supported || pattern.rows.some(r => r.length !== width)) {
    throw new RangeError("需要 6×6、6×8、8×6、8×8、9×8 或 10×8 的完整图案");
  }
  // The back (+Z) of the physical tile is the top of the written picture.
  const colours = [...pattern.rows].reverse().flatMap(r => [...r].map(c => {
    const colour = pattern.palette[c];
    if (!catalogue.colours.has(colour)) throw new RangeError(`未定义像素色 ${c}`);
    return colour;
  }));
  const backing = Object.values(pattern.palette)[0];
  const steps = tilePicture(colours, width, depth, layout, catalogue, backing);
  // Keep the same support layout and rerun the cover without the picture's colour constraints.
  const anyColour = tilePicture(colours.map(() => backing), width, depth, layout, catalogue, backing);
  const count = steps.flat().length;
  return {
    category: "mosaic", style: pattern.id, size: width + "x" + depth, width, depth,
    family: pattern.id.startsWith("digit-") ? "mosaic-numbers" : "mosaic-" + pattern.id,
    variant: layout, variantLabel: pattern.id.startsWith("digit-") ? `数字 ${pattern.id.slice(6)} · ${width}×${depth}` : `${width}×${depth} 凸点`, series: "A", maxPieces: width * depth + 4,
    colourImportant: true, anyColourPieces: anyColour.flat().length,
    model: { id: pattern.publishedId ?? ("mosaic-" + pattern.id + "-" + width), name: pattern.name, theme: "像素画",
      difficulty: count <= 16 ? 1 : 2, steps },
  };
}
