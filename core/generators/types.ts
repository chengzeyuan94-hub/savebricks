import type { Model } from "../types";

export type Series = "A" | "B" | "C" | "D" | "E";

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
  size: "A" | "B";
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
    verification: "待验证";
  };
  loadVerification: "待验证";
  /** Clear area inside a rimmed platform. */
  figureFootprintCm?: { width: number; depth: number };
}

export interface UtilityCandidate extends Candidate {
  category: "mosaic" | "desk" | "display" | "mini";
  size: string;
}

export type LibraryCandidate = BoxCandidate | BaseCandidate | UtilityCandidate;
