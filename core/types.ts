// Shared model types for 拼啥 (see docs/SPEC.md). No DOM, no Node APIs.

/** Grid cell (i, j) in part-local footprint or (x, z) in world grid, in studs. */
export type Cell = [number, number];

export type PartKind =
  | "brick"
  | "plate"
  | "tile"
  | "slope"
  | "slope-inverted"
  | "round"
  | "curved"
  | "cone";

/** One entry of catalog/parts.json. */
export interface PartDef {
  id: string;
  ldraw: string;
  name_zh: string;
  name_en: string;
  kind: PartKind | string;
  rank?: number;
  /** footprint in studs along local X */
  w: number;
  /** footprint in studs along local Z */
  d: number;
  /** body height in plates (studs excluded) */
  h: number;
  cells: Cell[];
  top: Cell[];
  bottom: Cell[];
  bbox: { minX: number; minZ: number; topY: number };
  source?: { top?: string; bottom?: string };
}

export interface PartsFile {
  version: number;
  parts: PartDef[];
}

/** One entry of catalog/colours.json. */
export interface ColourDef {
  code: number;
  name_zh: string;
  name_en: string;
  rgb: string;
  edge?: string;
}

export interface ColoursFile {
  version: number;
  colours: ColourDef[];
}

/** Indexed catalogue used by every core function. Build with `makeCatalogue`. */
export interface Catalogue {
  parts: Map<string, PartDef>;
  colours: Map<number, ColourDef>;
  partList: PartDef[];
  colourList: ColourDef[];
}

export type Rot = 0 | 90 | 180 | 270;

export type ColourSpec = number | "any";

/** A placed part in a model source (grid units: x, z studs; layer plates). */
export interface Placement {
  part: string;
  colour: ColourSpec;
  x: number;
  z: number;
  layer: number;
  rot: Rot;
  region?: string;
}

/** Model source format (models/fixed/<id>.json). */
export interface Model {
  id: string;
  name: string;
  theme?: string;
  difficulty?: number;
  steps: Placement[][];
}

/** One inventory line: a mould in one colour with a count. */
export interface InventoryItem {
  part: string;
  colour: number;
  count: number;
}

/** Colours per placement, same shape as `model.steps` (LDraw colour codes). */
export type ColourAssignment = number[][];

export interface MissingItem {
  part: string;
  colour: number;
  count: number;
}

export interface MatchResult {
  modelId: string;
  /** true when this result was produced by the tiler from an adaptive shape */
  adaptive: boolean;
  buildable: boolean;
  missing: MissingItem[];
  /** total number of missing pieces (sum of missing counts) */
  missingCount: number;
  /** 1 ≤ missingCount ≤ 3: the UI may show "只差几件" */
  nearlyBuildable: boolean;
  /** colour per placement, same shape as model.steps; missing pieces get designer colour or 71 */
  assignment: ColourAssignment;
  /** true per placement when an inventory brick was assigned (same shape as steps) */
  assigned: boolean[][];
  /** placements whose assigned colour equals the designer colour ("any" counts as exact) / pieces */
  exactColourShare: number;
  /** assigned pieces of the model / total inventory pieces (0 if inventory empty) */
  inventoryShare: number;
  pieces: number;
  score: number;
  /** present for adaptive results: the tiled model (its id is the variant id) */
  model?: Model;
  /** adaptive results: family id and the variant's size label */
  family?: string;
  label?: string;
}

export type AdaptiveUnit = "brick" | "plate";

export interface AdaptiveLayer {
  cells: Cell[];
  region?: string;
  /** overrides the shape unit for this layer (e.g. a plate base under brick layers) */
  unit?: AdaptiveUnit;
}

/**
 * Adaptive shape (one concrete variant). Layers are stacked bottom-up; layer i starts at the
 * grid layer equal to the summed heights (brick 3, plate 1) of the layers below it.
 */
export interface AdaptiveShape {
  id: string;
  name: string;
  theme?: string;
  difficulty?: number;
  unit: AdaptiveUnit;
  layers: AdaptiveLayer[];
  /** family id this variant belongs to */
  family?: string;
  /** child-friendly size label, e.g. "长 8 · 高 3" */
  label?: string;
  /** generator parameters the variant was made from */
  params?: Record<string, number | string>;
}

/** A family of size variants of one adaptive model (expanded form, as in web/public/library/adaptive.json). */
export interface AdaptiveFamily {
  id: string;
  name: string;
  theme?: string;
  difficulty?: number;
  variants: AdaptiveShape[];
}

export type AdaptiveGenerator = "wall" | "tower" | "pyramid" | "stairs" | "house";

/**
 * Source form in models/adaptive/<id>.json: a generator plus parameter blocks; each block is a
 * cartesian product of its value lists. Expanded by `expandFamily` (core/shapes.ts).
 */
export interface AdaptiveSource {
  id: string;
  name: string;
  theme?: string;
  difficulty?: number;
  generator: AdaptiveGenerator;
  params: Array<Record<string, Array<number | string>>>;
}

export type CheckCode =
  | "unknown_part"
  | "unknown_colour"
  | "overlap"
  | "disconnected"
  | "not_bottom_up"
  | "step_size"
  | "floating_step_piece"
  | "single_stud";

/** [stepIndex, indexInStep], both 0-based */
export type PlacementRef = [number, number];

export interface CheckError {
  code: CheckCode;
  message: string;
  placements: PlacementRef[];
}

export interface CheckStats {
  pieces: number;
  steps: number;
  /** number of connected (stud-joined) piece pairs */
  connections: number;
  /** total number of stud-to-socket joins */
  studConnections: number;
  components: number;
  /** highest body top layer (exclusive), in plates */
  heightPlates: number;
  /** world grid bounds of occupied cells */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number } | null;
}

export interface CheckResult {
  ok: boolean;
  errors: CheckError[];
  stats: CheckStats;
}

export function makeCatalogue(parts: PartsFile | PartDef[], colours: ColoursFile | ColourDef[]): Catalogue {
  const partList = Array.isArray(parts) ? parts : parts.parts;
  const colourList = Array.isArray(colours) ? colours : colours.colours;
  return {
    parts: new Map(partList.map((p) => [p.id, p])),
    colours: new Map(colourList.map((c) => [c.code, c])),
    partList,
    colourList,
  };
}

/** Default colour for "any" placements and missing pieces without designer colour (Light Bluish Grey). */
export const DEFAULT_COLOUR = 71;
