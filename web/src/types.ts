// Web-side types mirroring docs/SPEC.md. Core types are imported where core provides them.

export type { PartDef as CatalogPart, ColourDef as CatalogColour, InventoryItem, Model, Placement, MatchResult, AdaptiveShape, Catalogue } from "@core/types";

export interface Detection {
  id: string;
  bbox: [number, number, number, number];
  polygon: [number, number][];
  part: string;
  colour: number;
  colour_candidates: { colour: number; score: number }[];
  candidates: { part: string; score: number }[];
  confidence: number;
  uncertain: boolean;
}

export interface Recognition {
  image: { width: number; height: number };
  detections: Detection[];
  crowded: boolean;
  timings?: { segment_s: number; classify_s: number; total_s: number };
  version?: string;
}

/** A user's correction of one detection. */
export interface DetectionEdit {
  part?: string;
  colour?: number;
  deleted?: boolean;
  confirmed?: boolean;
}

/** A placement ready to render: part + colour + LDraw position and row-major 3×3 matrix. */
export interface RenderPlacement {
  part: string;
  colour: number;
  pos: [number, number, number];
  mat: [number, number, number, number, number, number, number, number, number];
  /** drawn see-through (a piece the user does not have) */
  ghost?: boolean;
}

