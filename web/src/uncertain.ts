// Grouping of uncertain detections for the results screen (pure; also used by Node scripts).
import type { Detection } from "./types";

export interface UncertainLike {
  det: Detection;
  part: string;
  colour: number;
}

export interface UncertainItem<T extends UncertainLike = UncertainLike> {
  /** `${part}|${colour}` of the top guess */
  key: string;
  part: string;
  colour: number;
  /** most confident first */
  members: T[];
  /** highest confidence in the group */
  top: number;
}

/** Group uncertain bricks sharing the same top candidate + colour; most likely groups first. */
export function groupUncertain<T extends UncertainLike>(list: T[]): UncertainItem<T>[] {
  const m = new Map<string, UncertainItem<T>>();
  for (const d of list) {
    if (d.part === "other") continue;
    const key = `${d.part}|${d.colour}`;
    const g = m.get(key) ?? { key, part: d.part, colour: d.colour, members: [], top: 0 };
    g.members.push(d);
    g.top = Math.max(g.top, d.det.confidence);
    m.set(key, g);
  }
  const items = [...m.values()];
  for (const g of items) g.members.sort((a, b) => b.det.confidence - a.det.confidence);
  return items.sort((a, b) => b.top - a.top || b.members.length - a.members.length || a.key.localeCompare(b.key));
}

export interface ConfirmationChoice { part: string; colour: number }
export interface PendingBrick<T extends UncertainLike = UncertainLike> {
  detection: T;
  choice: ConfirmationChoice;
}

// Product review v9-U2 supplied this initial cutoff. It is independent of the IMG_7620 replay.
const MIN_BATCH_SCORE = 0.05;

/** The single-piece ballot follows the recogniser, never the drawing's wish list. */
export function reviewCandidates(d: UncertainLike): Detection["candidates"] {
  const raw = (d.det.background_risk === true && Array.isArray(d.det.manual_candidates) && d.det.manual_candidates.length
    ? d.det.manual_candidates : d.det.candidates) ?? [];
  const ranked = raw.length ? raw.slice(0, 3) : [{ part: d.det.part, score: d.det.confidence }];
  return ranked.filter((c, i) => typeof c?.part === "string" && c.part !== "other" && Number.isFinite(c.score)
    && ranked.findIndex(other => other?.part === c.part) === i);
}

export function canBatchReview(item: PendingBrick): boolean {
  const d = item.detection;
  const first = d.det.candidates?.[0];
  return d.det.background_risk !== true && !!first && first.part !== "other" && first.part === item.choice.part
    && Number.isFinite(first.score) && first.score >= MIN_BATCH_SCORE && item.choice.colour === d.colour;
}

export function canBatchWithPhoto(item: PendingBrick, distinct?: ReadonlySet<string>): boolean {
  const { det } = item.detection;
  return det.uncertain && distinct?.has(det.id) === true && canBatchReview(item);
}

/** One uncertain physical brick can fill at most one missing position. Only
 * shapes that can be presented on its neutral three-choice ballot are eligible. */
export function neededConfirmations<T extends UncertainLike>(
  list: T[], missing: { part: string; colour: number; count: number }[], important: Set<string>,
): PendingBrick<T>[] {
  const slots = missing.flatMap((m) => Array.from({ length: m.count }, () => m));
  if (!slots.length) return [];
  const candidates = list.map((detection) => {
    const shapeScores = new Map(reviewCandidates(detection).map(c => [c.part, c.score]));
    const options = slots.flatMap((m, slot) => {
      const shapeScore = shapeScores.get(m.part) ?? 0;
      if (shapeScore <= 0 || m.part === "other") return [];
      const fixed = important.has(m.part + "|" + m.colour);
      const alternateSwatch = detection.det.colour_candidates?.find(c => c.colour === m.colour);
      const colourScore = fixed && detection.colour !== m.colour ? alternateSwatch?.score ?? 0 : 1;
      if (colourScore <= 0) return [];
      const score = shapeScore * colourScore;
      return [{ slot, score, choice: { part: m.part, colour: fixed ? m.colour : detection.colour } }];
    }).sort((a, b) => b.score - a.score);
    return { detection, options };
  }).filter(c => c.options.length);
  const assigned = new Map<number, { index: number; choice: ConfirmationChoice }>();
  const selected = new Set<number>();
  const edges = candidates.flatMap((candidate, index) => candidate.options.map(option => ({ ...option, index })));
  for (const { index, slot, choice } of edges.sort((a, b) => b.score - a.score)) {
    if (selected.has(index) || assigned.has(slot)) continue;
    assigned.set(slot, { index, choice });
    selected.add(index);
  }
  // Where shapes overlap, move an earlier selection only if another required
  // position can then be filled. A physical detection never occupies two slots.
  function place(index: number, visited: Set<number>): boolean {
    for (const { slot, choice } of candidates[index].options) {
      if (visited.has(slot)) continue;
      visited.add(slot);
      const previous = assigned.get(slot);
      if (!previous || place(previous.index, visited)) {
        assigned.set(slot, { index, choice });
        return true;
      }
    }
    return false;
  }
  for (let i = 0; i < candidates.length && assigned.size < slots.length; i++) {
    if (!selected.has(i)) place(i, new Set());
  }
  return [...assigned.values()].sort((a, b) => a.index - b.index)
    .map(({ index, choice }) => ({ detection: candidates[index].detection, choice }));
}
