// Pure recommendation logic (no DOM): library normalisation + grouping of core matcher results.
// Used by the app (engine.ts) and by Node scripts (e2e/plan-counts.ts).
import { makeStock, stockTotal } from "@core/assign";
import type { ColourPolicy } from "@core/colour-policy";
import { compilePrd5, matchPrd5, prd5PlacementColour } from "@core/prd5-match";
import { recommendTiers } from "@core/recommend-tiers";
import { matchLibrary, matchModel } from "@core/matcher";
import { expandFamily } from "@core/shapes";
import type { AdaptiveFamily, AdaptiveSource, Catalogue, InventoryItem, MatchResult } from "@core/types";
import type { Model } from "./types";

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
  colourStatus?: "ready" | "alternate" | "missing";
  substituted?: boolean;
  fixedMissing?: InventoryItem[];
  /** Outstanding designer-colour requirements, including any genuinely missing moulds. */
  confirmationMissing?: MatchResult["missing"];
  /** display name: fixed model name, or family name for adaptive models */
  name: string;
  /** adaptive size label, e.g. "迷你号 4×4" */
  label?: string;
}

export interface Recommendations {
  /** Every fully buildable plan, including permissible colour substitutions. */
  ready: Plan[];
  /** Buildable with all colour-critical placements satisfied. */
  exact: Plan[];
  /** Physically buildable with a substitution on a colour-critical placement. */
  alternate: Plan[];
  /** 1–3 missing pieces */
  almost: Plan[];
  /**
   * fill-up so the page never shows fewer than 3 cards: the models missing the fewest pieces
   * (5 when nothing is buildable or almost buildable)
   */
  closest: Plan[];
  all: Plan[];
  smallTiers?: { immediate: Plan[]; next?: Plan; nextMissing?: MatchResult["missing"] };
}

/** Adaptive variants smaller than this are not offered (a 2-plate "pyramid" is not a model). */
export const MIN_ADAPTIVE_PIECES = 4;

export function isAlmost(m: MatchResult): boolean {
  return !m.buildable && m.missingCount >= 1 && m.missingCount <= 3;
}

/** Old saved drawings predate per-placement metadata. Ambiguous BOM rows are
 * resolved by the authored picture region, so a backing brick of the same
 * mould and swatch cannot consume a pixel's reservation. */
function policyFor(model: Model): ColourPolicy {
  if (model.colourPolicy && model.colourPolicy.placementRegions.length === model.steps.length
    && model.steps.every((row, i) => model.colourPolicy!.placementRegions[i]?.length === row.length)) return model.colourPolicy;
  const fixed = new Set<string>();
  const flexible = new Set<string>();
  for (const row of model.partsList ?? []) {
    if (row.colourImportant !== undefined) (row.colourImportant ? fixed : flexible).add(row.part + "|" + row.colour);
  }
  const regions: ColourPolicy["regions"] = Object.create(null);
  const placementRegions = model.steps.map((row, si) => row.map((p, pi) => {
    const swatch = p.part + "|" + p.colour;
    const specified = fixed.has(swatch) !== flexible.has(swatch) ? fixed.has(swatch) : undefined;
    const important = p.colour !== "any" && (specified ?? (fixed.has(swatch) ? p.region === "picture" : model.colourImportant ?? (p.region === "picture")));
    const key = (important ? "fixed:" : "flex:") + (p.region || si + "/" + pi);
    regions[key] = { colourImportant: important };
    return key;
  }));
  return { regions, placementRegions };
}

export function importantColours(model: Model): Set<string> {
  const p = policyFor(model);
  const keys = new Set<string>();
  model.steps.forEach((row, si) => row.forEach((piece, pi) => {
    if (p.regions[p.placementRegions[si][pi]].colourImportant) keys.add(piece.part + "|" + piece.colour);
  }));
  return keys;
}

const policies = new WeakMap<Model, { policy: ColourPolicy; demand: ReturnType<typeof compilePrd5> }>();
function compiled(model: Model) {
  let cached = policies.get(model);
  if (!cached) {
    const policy = policyFor(model);
    cached = { policy, demand: compilePrd5(model, policy) };
    policies.set(model, cached);
  }
  return cached;
}

/** First allocate the solver's colour plan, with fixed placements first. Only
 * then use remaining bricks of the correct mould for a physically buildable
 * mixed-colour preview. Every assigned placement spends one inventory unit. */
function assessModel(model: Model, inventory: InventoryItem[], ordinary: MatchResult) {
  const { policy, demand } = compiled(model);
  const stock = makeStock(inventory);
  const result = matchPrd5(demand, stock);
  const cells = model.steps.flatMap((row, si) => row.map((p, pi) => {
    const region = policy.placementRegions[si][pi];
    const fixed = policy.regions[region].colourImportant;
    const colour = prd5PlacementColour(p, region, result);
    return { si, pi, p, colour, fixed };
  })).sort((a, b) => Number(b.fixed) - Number(a.fixed));
  const assigned = model.steps.map(row => row.map(() => false));
  const assignment: number[][] = model.steps.map(row => row.map(p => p.colour === "any" ? 71 : p.colour));
  function take(cell: typeof cells[number], colour: number) {
    const pool = stock.get(cell.p.part);
    const left = pool?.get(colour) ?? 0;
    if (left < 1 || !pool) return false;
    pool.set(colour, left - 1);
    assigned[cell.si][cell.pi] = true;
    assignment[cell.si][cell.pi] = colour;
    return true;
  }
  const rest = cells.filter(cell => !take(cell, cell.colour));
  const missing = new Map<string, InventoryItem>();
  for (const cell of rest) {
    const pool = stock.get(cell.p.part);
    const substitute = pool && [...pool].filter(([, n]) => n > 0).sort(([a, countA], [b, countB]) => countB - countA || a - b)[0];
    if (substitute && take(cell, substitute[0])) continue;
    assignment[cell.si][cell.pi] = cell.colour;
    const key = cell.p.part + "|" + cell.colour;
    const row = missing.get(key) ?? { part: cell.p.part, colour: cell.colour, count: 0 };
    row.count++;
    missing.set(key, row);
  }
  const exact = cells.filter(({ p, si, pi }) => assigned[si][pi] && (p.colour === "any" || assignment[si][pi] === p.colour)).length;
  const exactColourShare = ordinary.pieces ? exact / ordinary.pieces : 0;
  const match = { ...ordinary, assignment, assigned, missing: [...missing.values()], exactColourShare,
    score: ordinary.score + .15 * (exactColourShare - ordinary.exactColourShare) };
  const colourStatus: NonNullable<Plan["colourStatus"]> = !ordinary.buildable ? "missing" : result.fixedMissing.length ? "alternate" : "ready";
  // One newly confirmed brick may simultaneously cover a missing mould and its
  // fixed colour. Count it once, reserving the colour-specific demand first.
  const confirmation = new Map(result.fixedMissing.map(row => [row.part + "|" + row.colour, { ...row }]));
  const coverage = new Map<string, number>();
  for (const row of result.fixedMissing) coverage.set(row.part, (coverage.get(row.part) ?? 0) + row.count);
  for (const row of missing.values()) {
    const fixed = coverage.get(row.part) ?? 0;
    const shared = Math.min(row.count, fixed);
    coverage.set(row.part, fixed - shared);
    if (row.count === shared) continue;
    const key = row.part + "|" + row.colour;
    const line = confirmation.get(key) ?? { ...row, count: 0 };
    line.count += row.count - shared;
    confirmation.set(key, line);
  }
  return { match, colourStatus, fixedMissing: result.fixedMissing, substituted: exact < ordinary.pieces - ordinary.missingCount,
    confirmationMissing: [...confirmation.values()] };
}

/** Recreate the designer-colour omissions from a saved physical assignment, including old builds. */
export function assignedFixedMissing(model: Model, match: MatchResult): InventoryItem[] {
  if (!match.buildable) return [];
  const { policy } = compiled(model);
  const missing = new Map<string, InventoryItem>();
  model.steps.forEach((step, si) => step.forEach((p, pi) => {
    const fixed = policy.regions[policy.placementRegions[si][pi]].colourImportant;
    if (!fixed || p.colour === "any" || p.colour === match.assignment[si]?.[pi]) return;
    const key = p.part + "|" + p.colour;
    const row = missing.get(key) ?? { part: p.part, colour: p.colour, count: 0 };
    row.count++;
    missing.set(key, row);
  }));
  return [...missing.values()];
}

/** Existing inventory may physically cover a model while mixing colours within
 * a single flexible region. Compare the actual assignments across ALL steps,
 * including a build resumed after retaking a photo. */
export function colourPreviewGap(model: Model, match: MatchResult): number {
  const { policy } = compiled(model);
  const groups = new Map<string, { counts: Map<number, number>; replaced: boolean; total: number }>();
  model.steps.forEach((row, si) => row.forEach((p, pi) => {
    const region = policy.placementRegions[si][pi];
    if (policy.regions[region].colourImportant || !match.assigned[si]?.[pi]) return;
    const colour = match.assignment[si][pi];
    const group = groups.get(region) ?? { counts: new Map(), replaced: false, total: 0 };
    group.counts.set(colour, (group.counts.get(colour) ?? 0) + 1);
    group.total++;
    group.replaced ||= p.colour === "any" || colour !== p.colour;
    groups.set(region, group);
  }));
  let short = 0;
  for (const group of groups.values()) if (group.replaced) short += group.total - Math.max(...group.counts.values());
  return short;
}

export function matchInventory(model: Model, items: InventoryItem[]): MatchResult {
  const stock = makeStock(items, part => part !== "other");
  return assessModel(model, items, matchModel(model, stock, stockTotal(stock))).match;
}

/** The tiler may favour a two-piece version. Keep searching its family for a displayable model. */
function nextEligibleVariant(first: MatchResult, family: AdaptiveFamily, inventory: InventoryItem[], cat: Catalogue): MatchResult | undefined {
  let variants = family.variants;
  let next = first;
  while (next.pieces < MIN_ADAPTIVE_PIECES) {
    const remaining = variants.filter((v) => v.id !== next.modelId);
    if (!remaining.length || remaining.length === variants.length) return;
    variants = remaining;
    const [candidate] = matchLibrary(inventory, [], cat, { adaptive: [{ ...family, variants }] });
    if (!candidate) return;
    next = candidate;
  }
  return next;
}

export function recommend(inventory: InventoryItem[], lib: Library, cat: Catalogue): Recommendations {
  const results = matchLibrary(inventory, lib.models, cat, { adaptive: lib.families });
  const byId = new Map(lib.models.map((m) => [m.id, m]));
  const families = new Map(lib.families.map((f) => [f.id, f]));
  const all: Plan[] = [];
  const seenFamily = new Set<string>();
  for (const first of results) {
    const family = first.adaptive ? families.get(first.family ?? first.modelId) : undefined;
    const r = first.adaptive && first.pieces < MIN_ADAPTIVE_PIECES
      ? family && nextEligibleVariant(first, family, inventory, cat)
      : first;
    if (!r) continue;
    const model = r.model ?? byId.get(r.modelId);
    if (!model) continue;
    if (r.adaptive) {
      const fam = r.family ?? r.modelId;
      if (seenFamily.has(fam)) continue; // never the same family twice
      seenFamily.add(fam);
      all.push({ key: "a:" + fam, model, match: r, colourStatus: r.buildable ? "ready" : "missing", substituted: false, confirmationMissing: r.missing, name: family?.name ?? model.name, label: r.label });
    } else all.push({ key: "f:" + r.modelId, model, ...assessModel(model, inventory, r), name: model.name });
  }
  const count = inventory.reduce((n, item) => n + item.count, 0);
  all.sort((a, b) => Number(b.match.buildable) - Number(a.match.buildable)
    || Number(b.colourStatus === "ready") - Number(a.colourStatus === "ready")
    || a.match.missingCount - b.match.missingCount
    || Math.abs(count - a.match.pieces) - Math.abs(count - b.match.pieces)
    || b.match.exactColourShare - a.match.exactColourShare
    || a.key.localeCompare(b.key));
  const ready = all.filter((p) => p.match.buildable);
  const exact = ready.filter((p) => p.colourStatus === "ready");
  const alternate = ready.filter((p) => p.colourStatus === "alternate");
  const almost = all.filter((p) => isAlmost(p.match));
  const shown = ready.length + almost.length;
  const closest = shown >= 3 ? [] : all.filter((p) => !p.match.buildable && !isAlmost(p.match)).slice(0, shown ? 3 - shown : 5);
  const tiers = recommendTiers(all);
  const next = tiers.nearestLarger[0];
  const smallTiers = tiers.mode === "small-ready" ? {
    immediate: tiers.smallReady, next, nextMissing: next?.match.missing,
  } : undefined;
  return { ready, exact, alternate, almost, closest, all, smallTiers };
}
