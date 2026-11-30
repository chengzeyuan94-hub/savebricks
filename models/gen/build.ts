// From the repo root: source env.sh && npx tsx models/gen/build.ts
// After rebuilding the prototype with tools/build-library.ts, rerun this to append the generated designs.
import fs from "node:fs";
import path from "node:path";
import { compileToLDraw } from "../../core/compiler";
import type { Series } from "../../core/generators/types";
import type { Placement } from "../../core/types";
import { recognitionFor } from "./recognition";
import { catalogue, root } from "../src/lib";
import { libraryEntry } from "./entries";
import { colourAudit, json, publishStagedFiles, stageColourRelease } from "./colour-publication";
import { renderDesigns } from "./render";
import { selectDesigns, type Review } from "./selection";
import { v9HandfulDesigns } from "./v9-miniatures";

const library = path.join(root, "web/public/library");
const releaseSeries: readonly string[] = ["A", "B", "C", "D", "E", "F"];
const stageArg = process.argv.find(a => a.startsWith("--stage="))?.slice(8);
if (stageArg && stageArg !== "v9" && stageArg !== "infra" && !releaseSeries.includes(stageArg)) throw new Error("Unknown stage: " + stageArg);
const evidence = path.join(root, stageArg === "F" ? "evidence/gen/v10" : "evidence/gen/v9");
const indexFile = path.join(library, "index.json");
const through = stageArg === "v9" ? "E" : stageArg ?? "F";
const { selected: cumulative, log: cumulativeLog } = selectDesigns(catalogue, through as Series | "infra");
// An incremental stage writes just its family of files. The default builds all families.
const v9Ids = new Set(v9HandfulDesigns.map(d => d.id));
function inStage({ candidate }: Review) {
  if (stageArg === "v9") return v9Ids.has(candidate.model.id);
  return !stageArg || (candidate.series ?? "infra") === stageArg;
}
const selected = cumulative.filter(inStage);
const log = cumulativeLog.filter(inStage);
if (!selected.length) throw new Error("No designs in requested stage");

const entries = selected.map(libraryEntry);
fs.mkdirSync(evidence, { recursive: true });
const tmp = path.join(root, ".tmp");
fs.mkdirSync(tmp, { recursive: true });
const stage = fs.mkdtempSync(path.join(tmp, "library-"));

try {
  for (const [i, { candidate }] of selected.entries()) {
    const { model } = candidate;
    const { entry, metadata } = entries[i];
    fs.mkdirSync(path.join(stage, model.id));
    fs.writeFileSync(path.join(stage, entry.metadata), json(metadata));
    fs.writeFileSync(path.join(stage, entry.ldr), compileToLDraw(model, catalogue));
  }
  const sheets = await renderDesigns(selected, stage);
  const audit = log.map(({ candidate, stats, score, status, reason }) =>
    [candidate.model.id, candidate.variant, stats.pieces, stats.steps, score ?? "", status, reason].join("\t"));
  fs.writeFileSync(path.join(stage, "candidates.tsv"),
    ["图纸ID\t参数组合\t件数\t步数\t得分\t结果\t原因", ...audit].join("\n") + "\n");

  // Preserve unrelated entries (including future additions). Refuse collisions with legacy assets.
  const index = JSON.parse(fs.readFileSync(indexFile, "utf8"));
  const newById = new Map(entries.map(({ entry }) => [entry.id, entry]));
  // Retire our own draft IDs when visual review changes the footprint. Remove only generated
  // files from the series being republished, after the new index is in place.
  const superseded: string[] = [];
  const retained = index.models.filter((old: { id: string; metadata?: string; series?: Series }) => {
    const entry = newById.get(old.id);
    if (entry && old.metadata !== entry.metadata) throw new Error("Existing library ID conflict: " + old.id);
    if (entry) {
      const merged: Record<string, unknown> = { ...old, ...entry };
      if (!("newMoulds" in entry)) {
        delete merged.newMoulds;
        delete merged.newMouldPieces;
      }
      newById.set(old.id, merged as typeof entry);
    }
    if (!entry && old.series && releaseSeries.includes(old.series) && (!stageArg || old.series === stageArg) && old.metadata === old.id + "/" + old.id + ".json") {
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(old.id)) throw new Error("Invalid generated ID: " + old.id);
      superseded.push(old.id);
      return false;
    }
    return !entry;
  }).map((old: { id: string; name: string; placements: Placement[][]; recognition?: string; family?: string; variantLabel?: string }) => ({
    ...old, recognition: recognitionFor(old.placements), family: old.family ?? old.id.replace(/-(big|small)$/, ""),
    variantLabel: old.variantLabel ?? old.name,
  }));
  const order = new Map<string, number>(index.models.map((m: { id: string }, i: number) => [m.id, i]));
  const models = [...retained, ...newById.values()].sort((a,b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
  const release = stageColourRelease(models, catalogue, library, stage);
  fs.writeFileSync(path.join(stage, "index.json"), json({ ...index, models: release.models }));
  const colourEvidence = colourAudit(release.models);
  fs.writeFileSync(path.join(stage, "colour-regions.tsv"), colourEvidence.regions);
  fs.writeFileSync(path.join(stage, "colour-manual.tsv"), colourEvidence.manual);
  for (const { entry } of entries) publishStagedFiles([entry.ldr, entry.image], stage, library);
  publishStagedFiles(release.files, stage, library);
  publishStagedFiles(["colour-regions.tsv", "colour-manual.tsv"], stage, evidence);
  for (const name of sheets) fs.renameSync(path.join(stage, name), path.join(evidence, stageArg === "v9" ? "new-" + name : name));
  const auditFile = stageArg ? "candidates-" + stageArg + ".tsv" : "candidates.tsv";
  fs.renameSync(path.join(stage, "candidates.tsv"), path.join(evidence, auditFile));
  fs.renameSync(path.join(stage, "index.json"), indexFile);
  for (const id of superseded) {
    const dir = path.join(library, id);
    for (const ext of ["ldr", "csv", "png", "json"]) fs.rmSync(path.join(dir, id + "." + ext), { force: true });
    if (fs.existsSync(dir) && !fs.readdirSync(dir).length) fs.rmdirSync(dir);
  }
  console.log(`${log.length} candidates, ${log.filter(r => r.status !== "failed").length} passed, ${selected.length} published, ${retained.length} retained`);
} finally {
  fs.rmSync(stage, { recursive: true, force: true });
}
