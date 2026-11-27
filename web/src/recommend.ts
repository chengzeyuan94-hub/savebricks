// Pure recommendation logic (no DOM): library normalisation + grouping of core matcher results.
// Used by the app (engine.ts) and by Node scripts (e2e/plan-counts.ts).
import { matchLibrary } from "@core/matcher";
import { expandFamily } from "@core/shapes";
import type { AdaptiveFamily, AdaptiveSource, Catalogue, InventoryItem, MatchResult, Model } from "@core/types";

export interface Library {
  models: Model[];
  families: AdaptiveFamily[];
}

/** index.json: {version, models: [{..., placements: Placement[][], steps: <count>}]}; adaptive.json v2: {version: 2, families}. */
export function normaliseLibrary(index: unknown, adaptive: unknown): Library {
  const raw = (index as { models?: Record<string, unknown>[] })?.models ?? [];
  const models = raw
    .map((m) => ({ ...m, steps: Array.isArray(m.steps) ? m.steps : m.placements }) as unknown as Model)
    .filter((m) => Array.isArray(m.steps) && m.steps.length > 0);
  const fams = (adaptive as { families?: (AdaptiveFamily | AdaptiveSource)[] })?.families ?? [];
  const families: AdaptiveFamily[] = [];
  for (const f of fams) {
    try {
      const e = expandFamily(f);
      if (e.variants.length) families.push(e);
    } catch {
      /* skip unknown generators */
    }
  }
  return { models, families };
}

export interface Plan {
  key: string;
  model: Model;
  match: MatchResult;
  /** display name: fixed model name, or family name for adaptive models */
  name: string;
  /** adaptive size label, e.g. "迷你号 4×4" */
  label?: string;
}

export interface Recommendations {
  /** fixed buildable first, then adaptive buildable */
  ready: Plan[];
  /** 1–3 missing pieces, at least half of the model owned */
  almost: Plan[];
  /**
   * fill-up so the page never shows fewer than 3 cards: the models missing the fewest pieces
   * (5 when nothing is buildable or almost buildable)
   */
  closest: Plan[];
  all: Plan[];
}

/** Adaptive variants smaller than this are not offered (a 2-plate "pyramid" is not a model). */
export const MIN_ADAPTIVE_PIECES = 4;

/** "只差几件": 1–3 bricks missing AND the user already owns at least half of the model. */
export function isAlmost(m: MatchResult): boolean {
  return !m.buildable && m.missingCount >= 1 && m.missingCount <= 3 && m.pieces - m.missingCount >= m.pieces / 2;
}

export function recommend(inventory: InventoryItem[], lib: Library, cat: Catalogue): Recommendations {
  const results = matchLibrary(inventory, lib.models, cat, { adaptive: lib.families });
  const byId = new Map(lib.models.map((m) => [m.id, m]));
  const famName = new Map(lib.families.map((f) => [f.id, f.name]));
  const all: Plan[] = [];
  const seenFamily = new Set<string>();
  for (const r of results) {
    const model = r.model ?? byId.get(r.modelId);
    if (!model) continue;
    if (r.adaptive) {
      if (r.pieces < MIN_ADAPTIVE_PIECES) continue;
      const fam = r.family ?? r.modelId;
      if (seenFamily.has(fam)) continue; // never the same family twice
      seenFamily.add(fam);
      all.push({ key: "a:" + fam, model, match: r, name: famName.get(fam) ?? model.name, label: r.label });
    } else all.push({ key: "f:" + r.modelId, model, match: r, name: model.name });
  }
  const ready = [...all.filter((p) => p.match.buildable && !p.match.adaptive), ...all.filter((p) => p.match.buildable && p.match.adaptive)];
  const almost = all.filter((p) => isAlmost(p.match));
  const shown = ready.length + almost.length;
  const taken = new Set([...ready, ...almost].map((p) => p.key));
  const closest = shown >= 3
    ? []
    : all
        .filter((p) => !taken.has(p.key))
        .sort((a, b) => a.match.missingCount - b.match.missingCount || (b.match.pieces - b.match.missingCount) / b.match.pieces - (a.match.pieces - a.match.missingCount) / a.match.pieces || b.match.score - a.match.score)
        .slice(0, shown === 0 ? 5 : 3 - shown);
  return { ready, almost, closest, all };
}
