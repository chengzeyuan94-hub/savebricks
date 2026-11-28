// Full-library sensitivity readout. Only catalogue MVP drawings compete for a recommendation.
import fs from "node:fs";
import path from "node:path";
import { matchLibrary } from "../../core/matcher";
import { makeStock, partTotal, type Stock } from "../../core/assign";
import type { ColourPolicy } from "../../core/colour-policy";
import { compilePrd5, matchPrd5 } from "../../core/prd5-match";
import type { ColourSpec, InventoryItem, Model, Placement } from "../../core/types";
import { catalogue, root } from "../src/lib";
import { buckets, retention, scenarioPiles, seed, type Distribution, type Keep, type ScenarioPile } from "./pile-scenarios";
import { recognitionFor } from "./recognition";

export interface SimModel extends Model { colourImportant?: boolean; series?: string; colourPolicy?: ColourPolicy }
export type Edition = "v6-before" | "v6-after" | "v8";
type ColourMode = "shape" | "strict" | "prd5" | "web";
export const v6Evidence = path.join(root, "evidence/gen/v6");
export const v8Evidence = path.join(root, "evidence/gen/v8");

export function frozenLibrary() {
  const file: {
    libraryCount: number; indexSha256: string;
    models: { id: string; name: string; series: string | null; colourImportant: boolean;
      demands: [string, ColourSpec, string, number][] }[];
  } = JSON.parse(fs.readFileSync(path.join(v6Evidence, "v4-model-demands.json"), "utf8"));
  const models: SimModel[] = file.models.map(({ demands, id, name, colourImportant, series }) => ({
    id, name, colourImportant, series: series ?? undefined, steps: [demands.flatMap(([part, colour, region, count]) =>
      Array.from({ length: count }, (): Placement => ({ part, colour, region, x: 0, z: 0, layer: 0, rot: 0 })))],
  }));
  return { models, libraryCount: file.libraryCount };
}

export function currentLibrary() {
  const file: { models: (Omit<SimModel, "steps"> & { placements: Placement[][] })[] } =
    JSON.parse(fs.readFileSync(path.join(root, "web/public/library/index.json"), "utf8"));
  return { libraryCount: file.models.length,
    models: file.models.map(({ placements, ...m }) => ({ ...m, steps: placements })) };
}

/** V6-after and V8 share this published roster. Appending drawings must not change a replay. */
export function v8Library(library = currentLibrary()) {
  const manifest = path.join(root, "evidence/gen/v9/library-before.json");
  const { ids }: { ids: string[] } = JSON.parse(fs.readFileSync(manifest, "utf8"));
  const old = new Set(ids);
  const models = library.models.filter(model => old.has(model.id));
  if (models.length !== ids.length || models.some((model, i) => model.id !== ids[i]))
    throw new Error("V8 图纸缺失、重复或次序已改变");
  return { models, libraryCount: models.length };
}

interface Requirement { part: string; total: number; fixed: Map<number, number> }
/** A descriptive region, e.g. 'eye', is still colour-specific. 'backing' is the explicitly
 * colour-flexible underside of mosaics. New authors may mark individual flexible pieces 'recolour'. */
export function strictRequirements(model: Model, policy: "strict" | "v4-picture" = "strict"): Requirement[] {
  const needs = new Map<string, Requirement>();
  for (const p of model.steps.flat()) {
    const row = needs.get(p.part) ?? { part: p.part, total: 0, fixed: new Map<number, number>() };
    row.total++;
    const fixed = policy === "v4-picture" ? p.region === "picture" : p.region !== "backing" && p.region !== "recolour";
    if (p.colour !== "any" && fixed) {
      row.fixed.set(p.colour, (row.fixed.get(p.colour) ?? 0) + 1);
    }
    needs.set(p.part, row);
  }
  return [...needs.values()];
}

/** Reserve exact-colour units first. Other units of the same mould can fulfil a flexible position. */
export function exactShortage(needs: Requirement[], stock: Stock): number {
  let missing = 0;
  for (const { part, total, fixed } of needs) {
    let fixedShortage = 0;
    for (const [colour, n] of fixed) fixedShortage += Math.max(0, n - (stock.get(part)?.get(colour) ?? 0));
    missing += Math.max(fixedShortage, total - partTotal(stock, part));
  }
  return missing;
}

interface Option { id: string; pieces: number; missing: number }
function tier(pieces: number): "upTo8" | "9to15" | "16plus" {
  return pieces <= 8 ? "upTo8" : pieces <= 15 ? "9to15" : "16plus";
}
export function rankOptions(options: Option[]) {
  const compare = (a: Option, b: Option) => a.missing - b.missing || b.pieces - a.pieces || a.id.localeCompare(b.id, "en");
  let best: Option | undefined, larger: Option | undefined;
  for (const option of options) {
    if (!best || compare(option, best) < 0) best = option;
    if (option.pieces > 8 && (!larger || compare(option, larger) < 0)) larger = option;
  }
  return { best, larger };
}

function newRow(distribution: Distribution, keep: Keep, colour: ColourMode, range: readonly [number, number]) {
  const bins = () => ({ none: 0, upTo8: 0, "9to15": 0, "16plus": 0 });
  return { distribution, keep, colour, range, samples: 0, physicalPieces: 0, recognizedPieces: 0,
    exact: 0, withinTwo: 0, exactByBestSize: bins(), withinTwoByBestSize: bins(),
    excludingUpTo8: { exact: 0, withinTwo: 0 },
    onlyTinyExact: { total: 0, largerNeedsOne: 0, largerNeedsTwo: 0, largerNeedsThree: 0, largerNeedsMore: 0 },
    onlyTinyWithinTwo: { total: 0, largerNeedsThree: 0 },
  };
}

type Row = ReturnType<typeof newRow>;
function record(row: Row, physical: number, recognized: number, options: Option[]) {
  row.samples++;
  row.physicalPieces += physical;
  row.recognizedPieces += recognized;
  const { best, larger } = rankOptions(options);
  const largerGap = larger?.missing ?? Infinity;
  if (largerGap === 0) row.excludingUpTo8.exact++;
  if (largerGap <= 2) row.excludingUpTo8.withinTwo++;
  if (best && best.missing === 0) {
    row.exact++;
    row.exactByBestSize[tier(best.pieces)]++;
    if (best.pieces <= 8) {
      const tiny = row.onlyTinyExact;
      tiny.total++;
      if (largerGap === 1) tiny.largerNeedsOne++;
      else if (largerGap === 2) tiny.largerNeedsTwo++;
      else if (largerGap === 3) tiny.largerNeedsThree++;
      else tiny.largerNeedsMore++;
    }
  } else row.exactByBestSize.none++;
  if (best && best.missing <= 2) {
    row.withinTwo++;
    row.withinTwoByBestSize[tier(best.pieces)]++;
    if (largerGap > 2) {
      row.onlyTinyWithinTwo.total++;
      if (largerGap === 3) row.onlyTinyWithinTwo.largerNeedsThree++;
    }
  } else row.withinTwoByBestSize.none++;
}

export function sensitivity(edition: Edition, initial = seed, home?: ScenarioPile[],
                            homeSource?: { source: string; sha256: string }) {
  const library = edition === "v6-before" ? frozenLibrary() : v8Library();
  const models = library.models.filter(m => recognitionFor(m.steps) === "mvp23");
  const requirements = new Map(models.map(m => [m.id, strictRequirements(m)]));
  const prd5 = edition === "v8" ? new Map(models.map(m => {
    if (!m.colourPolicy) throw new Error("发布图纸缺少颜色规则：" + m.id);
    return [m.id, compilePrd5(m, m.colourPolicy)];
  })) : undefined;
  const v4Pixels = new Map(models.filter(m => m.colourImportant).map(m => [m.id, strictRequirements(m, "v4-picture")]));
  const reviewCrosscheck = retention.map(keep => ({
    keep, samples: 0, excludingUpTo8: { exact: 0, withinTwo: 0 }, excludingUpTo12: { exact: 0, withinTwo: 0 },
  }));
  const rows: Row[] = [];
  const inventoryProfiles = [];
  const distributions: { distribution: Distribution; piles: ScenarioPile[] }[] = (["independent", "sets"] as const)
    .map(distribution => ({ distribution, piles: scenarioPiles(distribution, initial) }));
  if (home !== undefined || homeSource !== undefined) {
    if (edition !== "v8" || !home || !homeSource) throw new Error("家庭模拟需要 v8 口径、抽样堆和清单来源");
    if (home.length !== 300 || buckets.some(([lo, hi]) => home.filter(p => p.n >= lo && p.n <= hi).length !== 100))
      throw new Error("家庭分布的每个实物件数区间需要 100 个样本");
    distributions.push({ distribution: "home", piles: home });
  }
  for (const { distribution, piles } of distributions) {
    const mouldCounts: Record<string, number> = {};
    const homeColourCounts: Record<number, number> = {};
    const sourceCountHistogram: Record<number, number> = {};
    let platePieces = 0;
    for (const pile of piles) {
      const k = pile.sourceIds.length;
      sourceCountHistogram[k] = (sourceCountHistogram[k] ?? 0) + 1;
      for (const line of pile.inventories[1]) {
        mouldCounts[line.part] = (mouldCounts[line.part] ?? 0) + line.count;
        if (distribution === "home") homeColourCounts[line.colour] = (homeColourCounts[line.colour] ?? 0) + line.count;
        if (catalogue.parts.get(line.part)?.h === 1) platePieces += line.count;
      }
    }
    inventoryProfiles.push({ distribution, platePieces, totalPieces: piles.reduce((n, p) => n + p.n, 0),
      mouldCounts, sourceCountHistogram, ...(distribution === "home" ? { colourCounts: homeColourCounts } : {}) });
    for (const keep of retention) for (const range of buckets) {
      const shape = newRow(distribution, keep, "shape", range);
      const strict = newRow(distribution, keep, "strict", range);
      const grouped = newRow(distribution, keep, "prd5", range);
      for (const pile of piles) {
        if (pile.n < range[0] || pile.n > range[1]) continue;
        const inv: InventoryItem[] = pile.inventories[keep];
        const recognized = inv.reduce((total, line) => total + line.count, 0);
        const stock = makeStock(inv);
        const matches = matchLibrary(inv, models, catalogue);
        const options = matches.map(m => ({ id: m.modelId, missing: m.missingCount, pieces: m.pieces }));
        if (distribution === "independent" && range[0] === 15) {
          const audit = reviewCrosscheck.find(row => row.keep === keep)!;
          audit.samples++;
          let over8 = Infinity, over12 = Infinity;
          for (const option of options) {
            if (option.pieces <= 8) continue;
            const pixels = v4Pixels.get(option.id);
            const gap = pixels ? exactShortage(pixels, stock) : option.missing;
            over8 = Math.min(over8, gap);
            if (option.pieces > 12) over12 = Math.min(over12, gap);
          }
          audit.excludingUpTo8.exact += Number(over8 === 0);
          audit.excludingUpTo8.withinTwo += Number(over8 <= 2);
          audit.excludingUpTo12.exact += Number(over12 === 0);
          audit.excludingUpTo12.withinTwo += Number(over12 <= 2);
        }
        record(shape, pile.n, recognized, options);
        record(strict, pile.n, recognized, options.map(option => ({
          ...option, missing: exactShortage(requirements.get(option.id)!, stock),
        })));
        if (prd5) {
          record(grouped, pile.n, recognized, options.map(option => ({
            ...option, missing: matchPrd5(prd5.get(option.id)!, stock).missingCount,
          })));
        }
      }
      rows.push(shape, strict);
      if (prd5) rows.push(grouped);
    }
  }
  return { edition, seed: initial, libraryCount: library.libraryCount, mvpModels: models.length,
    drawsPerDistribution: 300, inventoryProfiles, rows, reviewCrosscheck,
    ...(homeSource ? { homeSource } : {}) };
}

export { newRow as createPileRow, record as recordPile };
