import type { MatchResult } from "./types";

/** The fields shared by matcher results and UI summaries of PRD5 matching. */
type TierMatch = Pick<MatchResult, "buildable" | "modelId" | "pieces" | "missingCount" | "missing">;
type Matched = TierMatch | { match: TierMatch };

export interface RecommendationTiers<T extends Matched = MatchResult> {
  /** The first card uses nearestLarger for "larger-ready" and "find-pieces",
   * or smallReady for "small-ready". "empty" means neither tier has a card. */
  mode: "larger-ready" | "small-ready" | "find-pieces" | "empty";
  /** Fully buildable models of 1–8 pieces. */
  smallReady: T[];
  /** All 9+ piece models tied for the fewest missing pieces, including zero. */
  nearestLarger: T[];
}

function matchOf(item: Matched): TierMatch {
  return "match" in item ? item.match : item;
}

/** Return original items so the UI can open their steps and read their missing
 * moulds and quantities. The matcher's missing colour may be a suggested design
 * colour; the model's colour policy determines which colours are mandatory.
 * Each tier prefers more pieces, then model ID.
 * An absent tier is empty. A nonzero larger gap is reported even if it exceeds
 * the matcher's “nearly buildable” threshold. */
export function recommendTiers<T extends Matched>(items: readonly T[]): RecommendationTiers<T> {
  const smallReady = items.filter(item => {
    const m = matchOf(item);
    return m.pieces > 0 && m.pieces <= 8 && m.buildable;
  });
  const larger = items.filter(item => matchOf(item).pieces >= 9);
  const gap = larger.reduce((min, item) => Math.min(min, matchOf(item).missingCount), Infinity);
  const nearestLarger = larger.filter(item => matchOf(item).missingCount === gap);
  let mode: RecommendationTiers["mode"] = "empty";
  if (gap === 0) mode = "larger-ready";
  else if (smallReady.length) mode = "small-ready";
  else if (nearestLarger.length) mode = "find-pieces";

  function bySizeAndId(left: T, right: T): number {
    const a = matchOf(left), b = matchOf(right);
    return b.pieces - a.pieces || (a.modelId < b.modelId ? -1 : a.modelId > b.modelId ? 1 : 0);
  }
  return { mode, smallReady: smallReady.sort(bySizeAndId), nearestLarger: nearestLarger.sort(bySizeAndId) };
}
