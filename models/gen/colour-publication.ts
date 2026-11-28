import fs from "node:fs";
import path from "node:path";
import { colourDecision, unnamedReviews, type ColourPolicySource } from "../../core/colour-policy";
import type { Catalogue } from "../../core/types";
import { makeColourFields, partsCSV } from "./entries";

export interface PublishedModel extends ColourPolicySource {
  csv?: string;
  metadata?: string;
  partsList: Parameters<typeof makeColourFields>[1];
}

export const json = (data: unknown) => JSON.stringify(data, null, 1) + "\n";

// Every release path re-evaluates the retained models, including the 56 legacy sources.
// Stage first so an unknown/unreviewed region cannot leave a partly annotated library.
export function stageColourRelease(models: PublishedModel[], catalogue: Catalogue, library: string, stage: string) {
  const files: string[] = [];
  function stageFile(relative: string, data: string) {
    const staged = path.join(stage, relative), delivered = path.join(library, relative);
    if (!fs.existsSync(staged) && fs.existsSync(delivered) && fs.readFileSync(delivered, "utf8") === data) return;
    fs.mkdirSync(path.dirname(staged), { recursive: true });
    fs.writeFileSync(staged, data);
    files.push(relative);
  }

  const annotated = models.map(model => {
    const { colourPolicy, partsList } = makeColourFields(model, model.partsList);
    const csv = model.csv ?? "csv/" + model.id + ".csv";
    stageFile(csv, partsCSV(partsList, catalogue));
    if (model.metadata) {
      const staged = path.join(stage, model.metadata);
      const metadata = JSON.parse(fs.readFileSync(fs.existsSync(staged) ? staged : path.join(library, model.metadata), "utf8"));
      stageFile(model.metadata, json({ ...metadata, colourPolicy, ...(metadata.partsList && { partsList }) }));
    }
    return { ...model, csv, colourPolicy, partsList };
  });
  return { models: annotated, files };
}

export function publishStagedFiles(files: string[], stage: string, library: string) {
  for (const name of files) {
    const destination = path.join(library, name);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.renameSync(path.join(stage, name), destination);
  }
}

export function colourAudit(models: ColourPolicySource[]) {
  const header = "图纸ID\t原始region\t生效分组\t颜色是否重要\t实际设计色:件数\t裁定依据";
  const rows = [header];
  for (const model of models) {
    const groups = new Map<string, Map<string, number>>();
    for (const p of model.placements.flat()) {
      const d = colourDecision(model, p);
      const k = [model.id, p.region ?? "未标注", d.group, d.colourImportant ? "是" : "否", d.reason].join("\t");
      const colours = groups.get(k) ?? new Map<string, number>();
      colours.set(String(p.colour), (colours.get(String(p.colour)) ?? 0) + 1);
      groups.set(k, colours);
    }
    for (const [key, colours] of groups) {
      const columns = key.split("\t");
      columns.splice(4, 0, [...colours].map(([colour, count]) => colour + ":" + count).join(","));
      rows.push(columns.join("\t"));
    }
  }
  const notes = ["图纸ID\t未标注件数\t人工判断"];
  for (const model of models) {
    const unlabelled = model.placements.flat().filter(p => !p.region).length;
    if (unlabelled) notes.push([model.id, unlabelled, unnamedReviews[model.id].note].join("\t"));
  }
  return { regions: rows.join("\n") + "\n", manual: notes.join("\n") + "\n" };
}
