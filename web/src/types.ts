// Web-side types mirroring docs/SPEC.md. Core types are imported where core provides them.

export type { PartDef as CatalogPart, ColourDef as CatalogColour, InventoryItem, Placement, MatchResult, AdaptiveShape, Catalogue } from "@core/types";

import type { Model as CoreModel } from "@core/types";

export type TargetChoice = { category: "toy" | "base" | "box"; planId?: string };

export interface ModelMeta {
  colourPolicy?: import("@core/colour-policy").ColourPolicy;
  category?: string;
  family?: string;
  variantLabel?: string;
  recognition?: string;
  image?: string;
  size?: string;
  figures?: number;
  figureFit?: string;
  figureFootprintCm?: { width: number; depth: number };
  figureClearanceCm?: number;
  cavityCm?: { width: number; depth: number; height: number };
  cavityNote?: string;
  width?: number;
  depth?: number;
  wallDepth?: number;
  magnetLocation?: string;
  magnet?: { face: string; x: number; layer: number; widthStuds: number; heightPlates: number; suggestion?: string; verification?: string };
  loadVerification?: string;
  loadNote?: string;
  colourImportant?: boolean;
  partsList?: { part: string; colour: number | "any"; count: number; colourImportant?: boolean; allowSplit?: boolean }[];
  stats?: { heightPlates: number; bounds?: { minX: number; maxX: number; minZ: number; maxZ: number } };
  待实物试拼?: boolean;
}
export type Model = CoreModel & ModelMeta;
export interface Detection {
  photoId?: string;
  background_risk?: boolean;
  /** Shape guesses reserved by the recogniser for individual review of a background-risk detection. */
  manual_candidates?: { part: string; score: number }[];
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
  /** The latest exposure is last. Unversioned detections belong to the original photo. */
  photos?: { id: string; width: number; height: number; demoSource?: "upload" | "sample" }[];
  image: { width: number; height: number };
  detections: Detection[];
  crowded: boolean;
  quality?: "low" | "ok";
  quality_reasons?: string[];
  timings?: { segment_s: number; classify_s: number; total_s: number };
  version?: string;
}

/** A user's correction of one detection. */
export interface DetectionEdit {
  /** None of the recogniser’s displayed shapes matched this physical detection. */
  noCandidate?: boolean;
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

