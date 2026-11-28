// Reannotate a published library in place while preserving its geometry, images and order.
import fs from "node:fs";
import path from "node:path";
import { catalogue, root } from "../src/lib";
import { colourAudit, json, publishStagedFiles, stageColourRelease } from "./colour-publication";

const library = path.join(root, "web/public/library");
const evidence = path.join(root, "evidence/gen/v9");
const file = path.join(library, "index.json");
const index = JSON.parse(fs.readFileSync(file, "utf8"));
const tmp = path.join(root, ".tmp");
fs.mkdirSync(tmp, { recursive: true });
const stage = fs.mkdtempSync(path.join(tmp, "colours-"));
try {
  const release = stageColourRelease(index.models, catalogue, library, stage);
  const audit = colourAudit(release.models);
  fs.writeFileSync(path.join(stage, "index.json"), json({ ...index, models: release.models }));
  fs.mkdirSync(evidence, { recursive: true });
  fs.writeFileSync(path.join(stage, "colour-regions.tsv"), audit.regions);
  fs.writeFileSync(path.join(stage, "colour-manual.tsv"), audit.manual);
  publishStagedFiles(release.files, stage, library);
  fs.renameSync(path.join(stage, "index.json"), file);
  publishStagedFiles(["colour-regions.tsv", "colour-manual.tsv"], stage, evidence);
  console.log(release.models.length + " models annotated, " + release.files.length + " CSV/JSON files updated.");
} finally {
  fs.rmSync(stage, { recursive: true, force: true });
}
