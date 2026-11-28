// Recommendation engine: library loading + core matcher/tiler, and render helpers.
import { ldrawTransform } from "@core/geometry";
import { catalog } from "./catalog";
import { normaliseLibrary, recommend as pureRecommend, type Library, type Recommendations } from "./recommend";
import type { InventoryItem, MatchResult, Model, RenderPlacement } from "./types";

const BASE = import.meta.env.BASE_URL;

export type { Library, Plan, Recommendations } from "./recommend";

let libP: Promise<Library> | null = null;

export function loadLibrary(): Promise<Library> {
  if (!libP) {
    libP = (async () => {
      const [a, b] = await Promise.all([
        fetch(`${BASE}library/index.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
        fetch(`${BASE}library/adaptive.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
      ]);
      return normaliseLibrary(a, b);
    })();
  }
  return libP;
}

export function recommend(inventory: InventoryItem[], lib: Library): Recommendations {
  const t0 = performance.now();
  const r = pureRecommend(inventory, lib, catalog().core);
  (window as unknown as { __pinshaMatchMs?: number }).__pinshaMatchMs = performance.now() - t0;
  return r;
}

/** Flatten a model into render placements, coloured with the matcher's assignment. */
export function renderPlacements(model: Model, assignment?: number[][], assigned?: boolean[][]): RenderPlacement[] {
  const cat = catalog();
  const out: RenderPlacement[] = [];
  model.steps.forEach((step, si) =>
    step.forEach((p, pi) => {
      const def = cat.partById.get(p.part);
      if (!def) return;
      const { pos, matrix } = ldrawTransform(def, p);
      const colour = assignment?.[si]?.[pi] ?? (p.colour === "any" ? 71 : p.colour);
      const ghost = assigned ? !assigned[si]?.[pi] : false;
      out.push({ part: p.part, colour, pos, mat: matrix as RenderPlacement["mat"], ghost });
    }),
  );
  return out;
}

/** Whether switching from the drawing to the assigned bricks changes a visible colour. */
export function hasAssignedColourChange(model: Model, match: MatchResult) {
  return model.steps.some((row, si) => row.some((p, pi) => {
    const assigned = match.assignment[si]?.[pi];
    return assigned != null && assigned !== (p.colour === "any" ? 71 : p.colour);
  }));
}

export function pieceCount(model: Model): number {
  return model.steps.reduce((s, st) => s + st.length, 0);
}

/** Parts needed by a model grouped by (part, colour) using the assignment, with how many are missing. */
export function bom(model: Model, match: MatchResult) {
  const m = new Map<string, { part: string; colour: number; count: number; missing: number }>();
  model.steps.forEach((step, si) =>
    step.forEach((p, pi) => {
      const colour = match.assignment[si]?.[pi] ?? 71;
      const k = `${p.part}|${colour}`;
      const e = m.get(k) ?? { part: p.part, colour, count: 0, missing: 0 };
      e.count++;
      if (!match.assigned[si]?.[pi]) e.missing++;
      m.set(k, e);
    }),
  );
  return [...m.values()].sort((a, b) => b.missing - a.missing || b.count - a.count);
}
