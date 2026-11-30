import type { Catalogue } from "../../core/types";
import type { LibraryCandidate, Series } from "../../core/generators/types";
import { extendedBoxCandidates } from "../../core/generators/box";
import { deskCandidates } from "../../core/generators/desk";
import { displayCandidates } from "../../core/generators/display";
import { miniatureCandidates } from "./miniatures";
import { mosaicCandidates } from "./patterns";
import { v10PhaseACandidates } from "./v10-designs";

export const seriesGenerators: Record<Series, (catalogue: Catalogue) => LibraryCandidate[]> = {
  A: mosaicCandidates,
  B: deskCandidates,
  C: extendedBoxCandidates,
  D: displayCandidates,
  E: miniatureCandidates,
  F: v10PhaseACandidates,
};
