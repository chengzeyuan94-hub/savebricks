// npx tsx models/gen/simulate-piles.ts [v8|v9] [--home-inventory=FILE] [--seed=N] [--save]
// The default reports shape, historical strict colour and PRD5 for the published library.
// A reviewed household inventory adds the third distribution. v6-before|v6-after
// retain the 36-cell format; baseline|infra|A|B|C|D|E replay the frozen V4 BOMs.
// v9 replays 54 historical cells and adds the website metric before/after new drawings.
import fs from "node:fs";
import { performance } from "node:perf_hooks";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeStock } from "../../core/assign";
import { matchLibrary } from "../../core/matcher";
import type { InventoryItem, Placement } from "../../core/types";
import { catalogue, root } from "../src/lib";
import { selectDesigns } from "./selection";
import { recognitionFor } from "./recognition";
import { currentLibrary, exactShortage, frozenLibrary, sensitivity, strictRequirements, v8Evidence, type SimModel } from "./pile-report";
import { homePiles, readHomeInventory } from "./home-piles";
import { webSensitivity } from "./web-sensitivity";
import { buckets, randomPiles, seed } from "./pile-scenarios";
export { buckets, randomPiles, seed } from "./pile-scenarios";

const outDir = path.join(root, "evidence/gen/v4");
function readModels(stage: string): SimModel[] {
  if (stage === "baseline") {
    // V3 had no colour-critical placements. Save its exact mould totals before seam repairs.
    const boms: Record<string, Record<string, number>> = JSON.parse(fs.readFileSync(path.join(outDir, "baseline-boms.json"), "utf8"));
    return Object.entries(boms).map(([id, bom]) => ({ id, name: id, steps: [Object.entries(bom).flatMap(([part, count]) =>
      Array.from({ length: count }, (): Placement => ({ part, colour: "any", x: 0, z: 0, layer: 0, rot: 0 })))] }));
  }
  const stages = ["infra", "A", "B", "C", "D", "E"];
  if (!stages.includes(stage)) throw new Error("Unknown simulation stage: " + stage);
  return frozenLibrary().models.filter(m => !m.series || stages.indexOf(m.series) <= stages.indexOf(stage));
}

// For a mould, enough pieces in total AND enough of each mandatory colour are required.
// Plain matcher results already account for shape. Coloured pixels reserve their exact colour first.
export function strictShortage(model: SimModel, inventory: InventoryItem[]): number {
  return exactShortage(strictRequirements(model, "v4-picture"), makeStock(inventory));
}

export function simulate(stage: string) {
  const models = readModels(stage).filter(m => recognitionFor(m.steps) === "mvp23");
  const byId = new Map(models.map(m => [m.id, m]));
  const piles = randomPiles();
  const rows = piles.map(({ n, inventory }) => {
    let min = Infinity;
    for (const r of matchLibrary(inventory, models, catalogue)) {
      const m = byId.get(r.modelId)!;
      // Colour constraints can only increase the shape-only shortage.
      if (r.missingCount >= min) continue;
      min = Math.min(min, m.colourImportant ? strictShortage(m, inventory) : r.missingCount);
    }
    return { n, min };
  });
  function stats(lo: number, hi: number) {
    const group = rows.filter(r => r.n >= lo && r.n <= hi);
    const buildable = group.filter(r => r.min === 0).length, hit = group.filter(r => r.min <= 2).length;
    return { range: [lo, hi], samples: group.length, buildable, hit, percent: +(100 * hit / group.length).toFixed(2) };
  }
  return { stage, seed, mvpModels: models.length, platePieces: piles.reduce((s,p) => s+p.nPlates,0),
    totalPieces: piles.reduce((s,p) => s+p.n,0), all: stats(15,80), groups: buckets.map(([lo,hi]) => stats(lo,hi)) };
}

export function benchmark() {
  const full = currentLibrary().models, piles = randomPiles();
  // Extend the production set with real, checked alternates. Skip duplicate placement lists.
  const stress = [...full];
  const geometry = new Set(full.map(m => JSON.stringify(m.steps)));
  for (const record of selectDesigns(catalogue).log) {
    if (stress.length >= Math.max(220, full.length)) break;
    if (record.status !== "alternate") continue;
    const { model, variant } = record.candidate;
    const key = JSON.stringify(model.steps);
    if (geometry.has(key)) continue;
    geometry.add(key);
    stress.push({ ...model, id: model.id + "-" + variant });
  }
  if (stress.length < 201) throw new Error("Insufficient eligible designs for 200+ benchmark");
  return [full, stress].map((models, index) => {
    const times: number[] = [];
    for (let i = 0; i < 55; i++) {
      const start = performance.now();
      matchLibrary(piles[(i * 43) % piles.length].inventory, models, catalogue);
      if (i >= 5) times.push(performance.now() - start);
    }
    times.sort((a,b) => a-b);
    return { workload: index ? "capacity" : "published", models: models.length, runs: times.length,
      medianMs: +((times[24] + times[25]) / 2).toFixed(2), p95Ms: +times[47].toFixed(2), maxMs: +times.at(-1)!.toFixed(2) };
  });
}

function saveReport(name: string, report: unknown, directory = v8Evidence) {
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, name + ".json");
  const temporary = file + "." + process.pid + ".tmp";
  try {
    fs.writeFileSync(temporary, JSON.stringify(report, null, 2) + "\n");
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const stage = args.find(s => !s.startsWith("--")) ?? "v8";
  const save = args.includes("--save");
  const evidence = stage === "v9" ? path.join(root, "evidence/gen/v9") : v8Evidence;
  if (stage === "v9" || stage === "v8" || stage === "v6-before" || stage === "v6-after") {
    const raw = args.find(a => a.startsWith("--seed="))?.slice(7);
    const initial = raw === undefined ? seed : Number(raw);
    if (!Number.isInteger(initial) || initial < 0 || initial > 0xffffffff || raw === "") throw new Error("Seed must be an unsigned 32-bit integer");
    const file = args.find(a => a.startsWith("--home-inventory="))?.slice("--home-inventory=".length);
    if (file !== undefined && (!file || stage !== "v8")) throw new Error("--home-inventory requires v8 and an inventory file");
    const home = stage === "v8" ? readHomeInventory(file) : undefined;
    const report = stage === "v9" ? webSensitivity(initial) : sensitivity(stage, initial, home && homePiles(initial, home.inventory),
      home && { source: home.source, sha256: home.sha256 });
    console.log(JSON.stringify(report));
    const name = stage === "v8" || stage === "v9" ? "simulation" : "v6-replay-" + stage.slice(3);
    if (save) saveReport(name + (initial === seed ? "" : "-seed-" + initial), report, evidence);
  } else {
    const report = simulate(stage);
    console.log(JSON.stringify(report));
    // Keep the historical published V4 evidence intact, including its original benchmark.
    if (save) saveReport("v4-replay-" + stage, report);
  }
  if (args.includes("--benchmark")) {
    const performanceReport = { node: process.version, platform: process.platform + "/" + process.arch, timings: benchmark() };
    console.log(JSON.stringify(performanceReport));
    if (save) saveReport("matcher-performance", performanceReport, evidence);
  }
}
