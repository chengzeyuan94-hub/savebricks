// Pick one design per style and size. All scores compare only structurally eligible candidates.
import fs from "node:fs";
import path from "node:path";
import { root } from "../src/lib";
import v3 from "./v3-variants.json";
import { mvpParts } from "./recognition";
import { seriesGenerators } from "./series";
import { resolvePieces } from "../../core/checker";
import { cellLayerKey } from "../../core/geometry";
import { baseCandidates } from "../../core/generators/base";
import { boxCandidates } from "../../core/generators/box";
import type { LibraryCandidate, Series } from "../../core/generators/types";
import { checkLibraryCandidate } from "../../core/library-checks";
import type { Catalogue, CheckStats } from "../../core/types";

export interface Review {
  candidate: LibraryCandidate;
  stats: CheckStats;
  status: "failed" | "alternate" | "selected";
  reason: string;
  score?: number;
}

function occupiedVolume(candidate: LibraryCandidate, catalogue: Catalogue) {
  const cells = new Set<string>();
  for (const { shape } of resolvePieces(candidate.model, catalogue)) {
    for (const [x, z] of shape.occupied) {
      for (let h = shape.layer; h < shape.layer + shape.h; h++) cells.add(cellLayerKey(x, z, h));
    }
  }
  return cells;
}

function difference<T>(a: Set<T>, b: Set<T>): number {
  let shared = 0;
  for (const cell of a) if (b.has(cell)) shared++;
  return 1 - shared / (a.size + b.size - shared);
}

export const selectionWeights = { economy: 30, brevity: 15, diversity: 30, mouldCoverage: 25 } as const;

function addUsage(usage: Map<string, number>, steps: LibraryCandidate["model"]["steps"]) {
  for (const id of new Set(steps.flat().map(p => p.part))) usage.set(id, (usage.get(id) ?? 0) + 1);
}

export function selectDesigns(catalogue: Catalogue, through: Series | "infra" = "F") {
  const candidates: LibraryCandidate[] = [...boxCandidates(catalogue), ...baseCandidates(catalogue)];
  const usage = new Map<string, number>();
  const originalDir = path.join(root, "models/fixed");
  for (const file of fs.readdirSync(originalDir).filter(f => f.endsWith(".json"))) {
    const model = JSON.parse(fs.readFileSync(path.join(originalDir, file), "utf8"));
    addUsage(usage, model.steps);
  }
  const frozen: Record<string, string> = v3;
  if (through !== "infra") for (const series of ["A","B","C","D","E","F"] as const) {
    const generator = seriesGenerators[series];
    if (generator) candidates.push(...generator(catalogue));
    if (series === through) break;
  }
  const byDesign = new Map<string, Review[]>();
  const variantKeys = new Set<string>();
  const log: Review[] = [];
  for (const candidate of candidates) {
    const id = candidate.model.id;
    const key = id + "/" + candidate.variant;
    if (variantKeys.has(key)) throw new Error("Repeated candidate: " + key);
    variantKeys.add(key);
    const check = checkLibraryCandidate(candidate, catalogue);
    const review: Review = {
      candidate, stats: check.stats, status: check.ok ? "alternate" : "failed",
      reason: check.errors.map(e => e.code + ": " + e.message).join(" | "),
    };
    log.push(review);
    if (!byDesign.has(id)) byDesign.set(id, []);
    byDesign.get(id)!.push(review);
  }

  const selected: Review[] = [];
  type Appearance = { shape: Set<string>; colours: Set<number | "any"> };
  const groups = new Map<string, Appearance[]>();
  for (const [id, variants] of byDesign) {
    const { category, size } = variants[0].candidate;
    const group = category + "/" + size;
    const existing = groups.get(group) ?? [];
    const ranked = variants.filter(v => v.status !== "failed").map(review => {
      const { candidate, stats } = review;
      const shape = occupiedVolume(candidate, catalogue);
      const colours = new Set(candidate.model.steps.flat().map(p => p.colour));
      const diversity = existing.length ? Math.min(...existing.map(prev =>
        0.6 * difference(shape, prev.shape) + 0.4 * difference(colours, prev.colours))) : 1;
      const economy = 1 - stats.pieces / candidate.maxPieces;
      const brevity = 1 - stats.steps / candidate.maxPieces;
      const moulds = [...new Set(candidate.model.steps.flat().map(p => p.part))].filter(id => mvpParts.has(id));
      const coverage = moulds.reduce((sum, id) => sum + 1 / Math.sqrt(1 + (usage.get(id) ?? 0)), 0) / (moulds.length || 1);
      const w = selectionWeights;
      review.score = Number((w.economy * economy + w.brevity * brevity + w.diversity * diversity + w.mouldCoverage * coverage).toFixed(3));
      return { review, shape, colours };
    }).sort((a, b) => b.review.score! - a.review.score!);

    const winner = frozen[id] ? ranked.find(r => r.review.candidate.variant === frozen[id]) : ranked[0];
    if (!winner) throw new Error(id + " has no eligible candidate: " + variants.map(v => v.reason).join("\n"));
    winner.review.status = "selected";
    winner.review.reason = frozen[id] ? "保留上一轮选定的发布参数" : "本款综合得分最高，同分按参数枚举顺序选首款";
    for (const { review } of ranked.filter(r => r !== winner)) {
      review.reason = "同款已选 " + winner.review.candidate.variant + "（得分 " + winner.review.score + "）";
    }
    addUsage(usage, winner.review.candidate.model.steps);
    selected.push(winner.review);
    groups.set(group, [...existing, { shape: winner.shape, colours: winner.colours }]);
  }

  for (const group of ["box/small", "box/medium", "box/large", "base/A", "base/B"]) {
    const styles = selected.filter(r => !r.candidate.series && r.candidate.category + "/" + r.candidate.size === group)
      .map(r => r.candidate.style);
    if (styles.length !== 5 || new Set(styles).size !== 5) throw new Error("Expected five styles in " + group);
  }
  if (selected.filter(r => !r.candidate.series).length !== 25) throw new Error("Expected 25 unique designs");
  return { selected, log };
}
