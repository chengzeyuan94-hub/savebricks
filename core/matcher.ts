// Matcher: which library models can be built from an inventory (docs/SPEC.md "Matcher").
import { assignColours, makeStock, partTotal, stockTotal, type AssignInput, type Stock } from "./assign";
import { checkModel } from "./checker";
import { tileBestVariant, type TileOptions } from "./tiler";
import {
  DEFAULT_COLOUR,
  type AdaptiveFamily,
  type AdaptiveShape,
  type Catalogue,
  type InventoryItem,
  type MatchResult,
  type MissingItem,
  type Model,
} from "./types";

export interface MatchOptions {
  /** colour shown for missing pieces whose designer colour is "any" (default 71) */
  defaultColour?: number;
  /**
   * adaptive families (expanded, see core/shapes.ts `expandFamily`) or single shapes; the best
   * variant of each is tiled from the inventory when fewer than `minBuildable` fixed models are buildable
   */
  adaptive?: Array<AdaptiveFamily | AdaptiveShape>;
  /** default 3 */
  minBuildable?: number;
  tiler?: TileOptions;
}

/** Match one model against a prepared stock. */
export function matchModel(model: Model, stock: Stock, inventoryPieces: number, defaultColour = DEFAULT_COLOUR): MatchResult {
  const flat: AssignInput[] = [];
  for (const step of model.steps) for (const p of step) flat.push(p);
  const pieces = flat.length;

  // buildable iff every mould is available in sufficient count (any colour)
  const need = new Map<string, number>();
  for (const p of flat) need.set(p.part, (need.get(p.part) ?? 0) + 1);
  let buildable = true;
  for (const [part, n] of need) if (partTotal(stock, part) < n) buildable = false;

  const colours = assignColours(flat, stock);
  const missingMap = new Map<string, MissingItem>();
  const assignment: number[][] = [];
  const assigned: boolean[][] = [];
  let k = 0;
  let exact = 0;
  let got = 0;
  for (const step of model.steps) {
    const a: number[] = [];
    const g: boolean[] = [];
    for (const p of step) {
      const c = colours[k++];
      const designer = p.colour === "any" ? defaultColour : p.colour;
      if (c === null) {
        a.push(designer);
        g.push(false);
        const key = `${p.part}|${designer}`;
        const m = missingMap.get(key);
        if (m) m.count++;
        else missingMap.set(key, { part: p.part, colour: designer, count: 1 });
      } else {
        a.push(c);
        g.push(true);
        got++;
        if (p.colour === "any" || p.colour === c) exact++;
      }
    }
    assignment.push(a);
    assigned.push(g);
  }
  const missing = [...missingMap.values()].sort((x, y) => (x.part < y.part ? -1 : x.part > y.part ? 1 : x.colour - y.colour));
  const missingCount = pieces - got;
  const exactColourShare = pieces ? exact / pieces : 0;
  const inventoryShare = inventoryPieces ? Math.min(1, got / inventoryPieces) : 0;
  const coverage = pieces ? got / pieces : 0;
  return {
    modelId: model.id,
    adaptive: false,
    buildable,
    missing,
    missingCount,
    nearlyBuildable: missingCount >= 1 && missingCount <= 3,
    assignment,
    assigned,
    exactColourShare,
    inventoryShare,
    pieces,
    // display score in [0, 1]; ranking does not depend on it
    score: 0.6 * coverage + 0.25 * inventoryShare + 0.15 * exactColourShare,
  };
}

/** Ranking: buildable first, then inventoryShare desc, then exactColourShare desc, then fewer missing, then id. */
export function compareResults(a: MatchResult, b: MatchResult): number {
  if (a.buildable !== b.buildable) return a.buildable ? -1 : 1;
  if (a.inventoryShare !== b.inventoryShare) return b.inventoryShare - a.inventoryShare;
  if (a.exactColourShare !== b.exactColourShare) return b.exactColourShare - a.exactColourShare;
  if (a.missingCount !== b.missingCount) return a.missingCount - b.missingCount;
  return a.modelId < b.modelId ? -1 : a.modelId > b.modelId ? 1 : 0;
}

/**
 * Match every model against the inventory; returns results ranked.
 * Inventory lines with unknown parts (e.g. "other") or count ≤ 0 are ignored.
 */
export function matchLibrary(
  inventory: InventoryItem[],
  models: Model[],
  catalogue: Catalogue,
  opts: MatchOptions = {},
): MatchResult[] {
  const stock = makeStock(inventory, (id) => catalogue.parts.has(id));
  const total = stockTotal(stock);
  const results = models.map((m) => matchModel(m, stock, total, opts.defaultColour ?? DEFAULT_COLOUR));
  const buildableFixed = results.filter((r) => r.buildable).length;
  if (opts.adaptive?.length && buildableFixed < (opts.minBuildable ?? 3)) {
    const inv: InventoryItem[] = [];
    for (const [part, m] of stock) for (const [colour, count] of m) inv.push({ part, colour, count });
    for (const fam of opts.adaptive) {
      const t = tileBestVariant(fam, inv, catalogue, opts.tiler);
      // only structurally valid models (strict checker) are ever offered
      if (!t.model.steps.length || !t.check.ok || !checkModel(t.model, catalogue).ok) continue;
      const flat = t.model.steps.flat();
      const pieces = flat.length;
      const missingCount = t.missing.reduce((s, m) => s + m.count, 0);
      const got = pieces - missingCount;
      const inventoryShare = total ? Math.min(1, got / total) : 0;
      results.push({
        modelId: t.model.id,
        adaptive: true,
        family: t.family,
        label: t.variant.label,
        buildable: t.ok,
        missing: t.missing,
        missingCount,
        nearlyBuildable: missingCount >= 1 && missingCount <= 3,
        assignment: t.model.steps.map((s) => s.map((p) => (p.colour === "any" ? DEFAULT_COLOUR : p.colour))),
        assigned: t.assigned,
        exactColourShare: pieces ? 1 : 0,
        inventoryShare,
        pieces,
        score: 0.6 * (pieces ? got / pieces : 0) + 0.25 * inventoryShare + 0.15 * (pieces ? 1 : 0),
        model: t.model,
      });
    }
  }
  return results.sort(compareResults);
}
