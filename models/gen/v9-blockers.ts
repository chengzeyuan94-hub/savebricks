// Paired attribution on the original V8 library. A lost pile has no surviving drawing
// under the stricter rule, even when the best drawing changes between rules.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeStock } from "../../core/assign";
import { compilePrd5, matchPrd5 } from "../../core/prd5-match";
import { compileWebDemand, matchWeb } from "../../core/web-match";
import type { MissingItem } from "../../core/types";
import { catalogue, root } from "../src/lib";
import { v8Library, type SimModel } from "./pile-report";
import { scenarioPiles, seed } from "./pile-scenarios";
import { recognitionFor } from "./recognition";

type Reason = "fixedColour" | "regionColour";
type Keep = 1 | 0.7;
type Limit = 0 | 2;
interface Cause { part: string; colour: number; pieces: number }
interface Case {
  model: string; shape: number; web: number; grouped: number;
  fixedColour: Cause[]; regionColour: Cause[];
  relief: { region: string; pieces: number }[];
}
interface Hit extends Cause { model: string; reason: Reason; cases: number }
type Counter = Map<string, Hit>;
const reasons: Reason[] = ["fixedColour", "regionColour"];

/** Each mould's incremental shortfall is shared among its unsatisfied swatches in
 * proportion to their shortfall. This averages over interchangeable assignments of
 * already-missing physical bricks. Credits sum to the incremental piece count. */
export function swatchCredits(deficits: MissingItem[], increment: number): Cause[] {
  if (increment === 0) return [];
  const total = deficits.reduce((n, row) => n + row.count, 0);
  if (increment < 0 || increment > total) throw new Error("Colour increment exceeds swatch deficits");
  return deficits.filter(r => r.count > 0).map(r => ({ part: r.part, colour: r.colour, pieces: increment * r.count / total }));
}

function fixedRegions(m: SimModel) {
  const policy = m.colourPolicy!;
  const regions = new Map<string, Map<string, MissingItem>>();
  m.steps.forEach((step, si) => step.forEach((p, pi) => {
    const region = policy.placementRegions[si][pi];
    if (!policy.regions[region].colourImportant || p.colour === "any") return;
    const needs = regions.get(region) ?? new Map<string, MissingItem>();
    const key = p.part + "/" + p.colour;
    const row = needs.get(key) ?? { part: p.part, colour: p.colour, count: 0 };
    row.count++;
    needs.set(key, row);
    regions.set(region, needs);
  }));
  return [...regions].map(([region, needs]) => ({ region, needs: [...needs.values()] }));
}

function originalCandidates() {
  const { models: originals } = v8Library();
  return originals.filter(m => recognitionFor(m.steps) === "mvp23" && m.steps.flat().length > 8).map(m => {
    if (!m.colourPolicy) throw new Error("Missing V8 colour policy: " + m.id);
    return { model: m.id, web: compileWebDemand(m, m.colourPolicy), grouped: compilePrd5(m, m.colourPolicy),
      regions: fixedRegions(m) };
  });
}

// Remove the fixed reservations of just one region. Per-mould physical demand is
// unchanged. Several regions may individually rescue the same pile.
function regionRelief(regions: ReturnType<typeof fixedRegions>, web: ReturnType<typeof matchWeb>) {
  return regions.map(({ region, needs }) => {
    const removed = new Map<string, number>();
    for (const need of needs) {
      const row = web.parts.find(r => r.part === need.part)!;
      const shortage = row.fixedMissing.find(r => r.colour === need.colour)?.count ?? 0;
      removed.set(need.part, (removed.get(need.part) ?? 0) + Math.min(need.count, shortage));
    }
    let pieces = 0;
    for (const [part, count] of removed) {
      const row = web.parts.find(r => r.part === part)!;
      pieces += Math.min(count, row.missing - row.shapeMissing);
    }
    return { region, pieces };
  }).filter(r => r.pieces > 0);
}

function evaluate(m: ReturnType<typeof originalCandidates>[number], stock: ReturnType<typeof makeStock>): Case {
  const web = matchWeb(m.web, stock);
  const grouped = matchPrd5(m.grouped, stock);
  const fixedColour: Cause[] = [], regionColour: Cause[] = [];
  for (const row of web.parts) {
    fixedColour.push(...swatchCredits(row.fixedMissing, row.missing - row.shapeMissing));
    const missing = grouped.missing.filter(r => r.part === row.part);
    const total = missing.reduce((n, r) => n + r.count, 0);
    const flexible = missing.map(r => ({
      ...r, count: r.count - (row.fixedMissing.find(f => f.colour === r.colour)?.count ?? 0),
    }));
    regionColour.push(...swatchCredits(flexible, total - row.missing));
  }
  return { model: m.model, shape: web.shapeMissingCount, web: web.missingCount, grouped: grouped.missingCount,
    fixedColour, regionColour, relief: web.shapeMissingCount <= 2 ? regionRelief(m.regions, web) : [] };
}

function byRange(keep: Keep, limit: Limit) {
  return { keep, limit, samples: 0, shapePass: 0, webPass: 0, groupedPass: 0,
    lostToFixedColour: 0, lostToRegionColour: 0, lost: [] as { pile: number; reason: Reason; eligibleModels: string[] }[],
    blockers: new Map() as Counter };
}

function credit(counter: Counter, model: string, reason: Reason, cause: Cause, times = 1) {
  const key = [model, cause.part, cause.colour, reason].join("/");
  const row = counter.get(key) ?? { ...cause, model, reason, cases: 0, pieces: 0 };
  row.cases += times;
  row.pieces += cause.pieces;
  counter.set(key, row);
}

function tally(row: ReturnType<typeof byRange>, cases: Case[], pile: number) {
  const shape = cases.filter(c => c.shape <= row.limit);
  const web = shape.filter(c => c.web <= row.limit);
  const grouped = web.filter(c => c.grouped <= row.limit);
  row.samples++;
  row.shapePass += Number(shape.length > 0);
  row.webPass += Number(web.length > 0);
  row.groupedPass += Number(grouped.length > 0);
  if (!shape.length || grouped.length) return;
  const reason = web.length ? "regionColour" : "fixedColour";
  if (web.length) row.lostToRegionColour++;
  else row.lostToFixedColour++;
  const witnesses = web.length ? web : shape;
  row.lost.push({ pile, reason, eligibleModels: witnesses.map(c => c.model) });
  for (const c of witnesses) for (const cause of c[reason]) credit(row.blockers, c.model, reason, cause);
}

function ranked(counter: Counter) {
  return [...counter.values()].sort((a, b) => b.cases - a.cases || b.pieces - a.pieces ||
    a.model.localeCompare(b.model, "en") || a.part.localeCompare(b.part, "en") ||
    a.colour - b.colour || a.reason.localeCompare(b.reason, "en"))
    .map(row => ({ ...row, pieces: Number(row.pieces.toFixed(4)) }));
}

export function v9Blockers(initial = seed) {
  const models = originalCandidates();
  const piles = scenarioPiles("independent", initial).filter(p => p.n >= 15 && p.n <= 25);
  const strata = [];
  const combined = new Map<Limit, Counter>([[0, new Map()], [2, new Map()]]);
  const counterfactuals = new Map<string, { model: string; region: string; evaluations: number;
    missingPiecesAvoided: number; rescuedModelCases: number; rescuedPileCases: number }>();
  for (const keep of [1, 0.7] as const) {
    const rows = ([0, 2] as const).map(limit => byRange(keep, limit));
    for (const [i, pile] of piles.entries()) {
      const stock = makeStock(pile.inventories[keep]);
      const cases = models.map(m => evaluate(m, stock));
      for (const row of rows) tally(row, cases, i + 1);
      const webPass = cases.some(c => c.web <= 2);
      for (const c of cases) for (const r of c.relief) {
        const key = c.model + "/" + r.region;
        const total = counterfactuals.get(key) ?? { model: c.model, region: r.region, evaluations: 0,
          missingPiecesAvoided: 0, rescuedModelCases: 0, rescuedPileCases: 0 };
        total.evaluations++;
        total.missingPiecesAvoided += r.pieces;
        if (c.web > 2 && c.web - r.pieces <= 2) {
          total.rescuedModelCases++;
          if (!webPass) total.rescuedPileCases++;
        }
        counterfactuals.set(key, total);
      }
    }
    for (const { blockers, ...row } of rows) {
      const hits = ranked(blockers);
      strata.push({ ...row, top10: hits.slice(0, 10), top10ByReason: Object.fromEntries(
        reasons.map(reason => [reason, hits.filter(r => r.reason === reason).slice(0, 10)])) });
      for (const h of blockers.values()) credit(combined.get(row.limit)!, h.model, h.reason, h, h.cases);
    }
  }
  const regionCounterfactuals = [...counterfactuals.values()].sort((a, b) =>
    b.rescuedPileCases - a.rescuedPileCases || b.missingPiecesAvoided - a.missingPiecesAvoided ||
    a.model.localeCompare(b.model, "en") || a.region.localeCompare(b.region, "en"));
  return { seed: initial, source: "v8", candidates: models.length, distribution: "independent", range: [15, 25],
    minimumDrawingPieces: 9, strata, combined: [...combined].map(([limit, counts]) => ({ limit, blockers: ranked(counts) })),
    regionCounterfactuals,
    method: {
      strata: "One-based physical pile in the original v8 size bucket. Each lost pile is counted once at a threshold: shape passes with no web option, or web passes with no grouped option.",
      blockers: "On lost piles, enumerate every drawing passing the previous threshold. Rank by model/pile/recall cases, then incremental missing pieces. Each swatch gets a proportional share of its mould's incremental deficit; original shape shortages and fixed deficits cannot be credited twice. Group colour is from the v8 optimal allocation, with its existing deterministic ties.",
      combined: "100% and 70% recall are separate evaluations of the same 100 physical piles. Each threshold is ranked separately. A pile can have multiple blocked drawings, moulds or colours.",
      regionCounterfactuals: "For shape-near drawings (<=2) across both recalls, relax only the named fixed region and recompute the exact web gap by mould. Report avoided pieces, drawing crossings and whole-pile recoveries at <=2. Counterfactuals are alternatives and are not additive.",
    } };
}

function asMarkdown(report: ReturnType<typeof v9Blockers>) {
  const lines = [
    "# 小堆下降分解与颜色卡点",
    "",
    `种子 \`${report.seed}\`。使用 v8 库中 ${report.candidates} 张 9 件以上的 MVP 图纸。独立抽件 100 堆，每堆 15–25 件，同一堆分别保留 100% 和 70% 的识别结果。`,
    "",
    "| 召回 | 可接受缺件 | 纯形状有方案 | 网页有方案 | v8 整组同色有方案 | 因关键色退出的堆 | 因整组同色退出的堆 |",
    "|---:|---:|---:|---:|---:|---:|---:|",
  ];
  for (const r of report.strata) lines.push(`| ${r.keep * 100}% | ≤${r.limit} | ${r.shapePass} | ${r.webPass} | ${r.groupedPass} | ${r.lostToFixedColour} | ${r.lostToRegionColour} |`);
  lines.push("", "只有前一口径仍有图纸可选、后一口径所有图纸都超出缺件门槛，才计作丢失一堆。对同一门槛，关键色与整组同色两列可以相加。", "",
    "## 最常见的图纸、模具与颜色组合", "",
    "以下两张表合并两档召回，采用差 ≤2 件门槛。每个退出的堆，检查上一级所有能过门槛的图纸；同一堆可有多张图纸、多个缺色，因此各行观测数不能相加为堆数。按出现的图纸×堆×召回次数降序，再按净增缺件数、图纸 ID、模具、色号、原因排序。整组配色的色号取自 v8 求解器选择的最优方案。", "",
    "模具原已缺的件先扣除。一个模具同时缺多种颜色时，新增缺件按各色的缺额比例分摊，因而件数可能含小数。每个模具的分摊之和等于本级相对上一级的净增缺件。");
  const hits = report.combined.find(r => r.limit === 2)!.blockers;
  for (const [title, rows] of [["全部卡点前十", hits], ["关键色卡点前十", hits.filter(r => r.reason === "fixedColour")]] as const) {
    lines.push("", "### " + title, "", "| 图纸 | 模具 | LDraw 色号 | 原因 | 观测数 | 净增缺件 |", "|---|---|---|---|---:|---:|");
    for (const r of rows.slice(0, 10)) {
      const colour = catalogue.colours.get(r.colour)?.name_zh ?? "";
      lines.push(`| ${r.model} | ${r.part} | ${colour} ${r.colour} | ${r.reason === "fixedColour" ? "关键色" : "整组同色"} | ${r.cases} | ${r.pieces} |`);
    }
  }
  lines.push("", "## 单独放宽一个保色区域的影响", "",
    "对形状差 ≤2 件的全部图纸做独立反事实，计算放宽一个区域后，网页缺件总数减少多少、多少张图纸重新达标、多少原本无任何达标图纸的堆因此得到方案。按挽回整堆的观测数、净减缺件数排序。各行是不同的假设，跨行不可累加。", "",
    "| 图纸 | 保色区域 | 净减缺件数 | 重新达标的图纸×堆×召回 | 挽回的整堆×召回 |",
    "|---|---|---:|---:|---:|");
  for (const r of report.regionCounterfactuals.slice(0, 10)) {
    lines.push(`| ${r.model} | ${r.region} | ${r.missingPiecesAvoided} | ${r.rescuedModelCases} | ${r.rescuedPileCases} |`);
  }
  lines.push("", `[逐堆编号、卡点和完整反事实数据](blockers-${report.seed}.json)`, "");
  return lines.join("\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const input = args.find(a => a.startsWith("--seed="))?.slice(7);
  const initial = input === undefined ? seed : Number(input);
  if (input === "" || !Number.isInteger(initial) || initial < 0 || initial > 0xffffffff) throw new Error("Invalid seed");
  const report = v9Blockers(initial);
  if (args.includes("--save")) {
    const dir = path.join(root, "evidence/gen/v9");
    fs.mkdirSync(dir, { recursive: true });
    const prefix = path.join(dir, "blockers-" + initial);
    fs.writeFileSync(prefix + ".json", JSON.stringify(report, null, 2) + "\n");
    fs.writeFileSync(prefix + ".md", asMarkdown(report));
  }
  console.log(JSON.stringify(report.strata.map(({ keep, limit, shapePass, webPass, groupedPass }) =>
    ({ keep, limit, shapePass, webPass, groupedPass }))));
}
