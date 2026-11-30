import type { Model } from "../types";

export type Series = "A" | "B" | "C" | "D" | "E" | "F";

interface Candidate {
  family?: string;
  variantLabel?: string;
  series?: Series;
  colourImportant?: boolean;
  anyColourPieces?: number;
  features?: Record<string, string | number | boolean | number[] | string[]>;
  model: Model;
  /** The ID identifies a published design. The variant identifies one parameter combination. */
  style: string;
  variant: string;
  maxPieces: number;
  /** Outer footprint in studs, from (0, 0). */
  width: number;
  depth: number;
}

export interface BoxCandidate extends Candidate {
  category: "box";
  size: "small" | "medium" | "large";
  compartments?: { x: number; z: number; width: number; depth: number; layers: number }[];
  wallThickness: number;
  /** Brick courses above the one-plate floor. */
  layers: number;
  cavityCm: { width: number; depth: number; height: number };
  /** Opening in the top of the front wall (z = 0). */
  notch?: { x: number; width: number; bottomLayer: number };
}

export interface BaseCandidate extends Candidate {
  category: "base";
  size: "A" | "B" | "figure-medium" | "figure-large";
  figures: number;
  /** Back wall occupies z = depth - wallDepth through depth - 1. */
  wallDepth: number;
  /** The specified rectangle extends in +x and +layer on the outside of the wall. */
  magnet: {
    x: number;
    layer: number;
    widthStuds: number;
    heightPlates: number;
    face: "maxZ";
    suggestion: string;
    verification: "待验证" | "承重待实物验证";
  };
  loadVerification: "待验证" | "承重待实物验证";
  /** Safety guidance for heavier blind-box figure fridge stands. */
  loadNote?: string;
  /** Clear area on the standing platform. */
  figureFootprintCm?: { width: number; depth: number };
  /** Minimum unobstructed vertical clearance above standing tiles (cm). */
  figureClearanceCm?: number;
  /** False for open-deck minifigure shelves without a 4-sided rim; defaults to true. */
  rimmedPlatform?: boolean;
  /** Platform deck plate layer (0 for ground-level minifigure bases; >0 for braced figure fridge bases). */
  platformLayer?: number;
}

export interface UtilityCandidate extends Candidate {
  category: "mosaic" | "desk" | "display" | "mini";
  size: string;
  /** Optional inner cavity dimensions (cm) for storage utility designs. */
  cavityCm?: { width: number; depth: number; height: number };
  /** Clear area inside a rimmed standing platform (e.g. desktop blind-box figure stands). */
  figureFootprintCm?: { width: number; depth: number };
  /** Minimum unobstructed vertical clearance above standing tiles (cm). */
  figureClearanceCm?: number;
  /** Tall backdrop metadata when a desktop figure stand includes a >=6 cm rear scene. */
  tallBackdrop?: boolean;
  backdropHeightCm?: number;
  /** Figure stand parameters validated by library-checks. */
  figureStand?: {
    tier: "medium" | "large";
    deckTileLayer: number;
    minClearancePlates: number;
    tallBackdrop?: boolean;
  };
}

export type LibraryCandidate = BoxCandidate | BaseCandidate | UtilityCandidate;
