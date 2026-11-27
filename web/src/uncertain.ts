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
