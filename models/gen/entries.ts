import type { Catalogue } from "../../core/types";
import { createColourPolicy, type ColourPolicySource } from "../../core/colour-policy";
import { DEFAULT_COLOUR } from "../../core/types";
import { newMouldStats, recognitionFor } from "./recognition";
import type { Review } from "./selection";

interface BOMLine { part: string; colour: number; count: number; colourImportant?: boolean; allowSplit?: boolean }

export function makeColourFields(source: ColourPolicySource, previous: readonly BOMLine[] = []) {
  const colourPolicy = createColourPolicy(source);
  const counts = new Map<string, Required<BOMLine>>();
  const original = new Map<string, { count: number; order: number }>();
  for (const [s, step] of source.placements.entries()) for (const [i, p] of step.entries()) {
    const colour = p.colour === "any" ? DEFAULT_COLOUR : p.colour;
    const { colourImportant } = colourPolicy.regions[colourPolicy.placementRegions[s][i]];
    const sku = p.part + "/" + colour;
    const total = original.get(sku) ?? { count: 0, order: original.size };
    total.count++;
    original.set(sku, total);
    const key = sku + "/" + colourImportant;
    const row = counts.get(key) ?? { part: p.part, colour, count: 0, colourImportant,
      allowSplit: previous.some(old => old.part === p.part && old.colour === colour && old.allowSplit) };
    row.count++;
    counts.set(key, row);
  }
  // Keep each original SKU at its original position. A mixed-use SKU gets adjacent
  // fixed and flexible rows. The prototype used first occurrence to break colour ties.
  const partsList = [...counts.values()].sort((a, b) => {
    const left = original.get(a.part + "/" + a.colour)!;
    const right = original.get(b.part + "/" + b.colour)!;
    return right.count - left.count || a.part.localeCompare(b.part) ||
      (source.category ? a.colour - b.colour : left.order - right.order) ||
      Number(b.colourImportant) - Number(a.colourImportant);
  });
  return { colourPolicy, partsList };
}

export function libraryEntry({ candidate, stats }: Review) {
  const { model, ...details } = candidate;
  const id = model.id;
  const files = { ldr: id + "/" + id + ".ldr", image: id + "/" + id + ".png",
    csv: id + "/" + id + ".csv", metadata: id + "/" + id + ".json" };
  const { colourPolicy, partsList } = makeColourFields({ ...details, id, placements: model.steps });
  const fit = (candidate.category === "base" || candidate.category === "display") && candidate.figureFootprintCm;
  const clearance = (candidate.category === "base" || candidate.category === "display") && candidate.figureClearanceCm;
  const magnet = candidate.category === "base" && candidate.magnet;
  const nm = newMouldStats(model.steps);
  const figureFitText = fit
    ? (clearance
      ? `适合底面不超过 ${fit.width}×${fit.depth} 厘米、高不超过 ${clearance} 厘米的手办`
      : `适合底面不超过 ${fit.width}×${fit.depth} 厘米的公仔`)
    : undefined;
  const metadata = {
    id, name: model.name, theme: model.theme, difficulty: model.difficulty,
    ...details, ...files,
    family: candidate.family ?? candidate.category + "-" + candidate.style,
    variantLabel: candidate.variantLabel ?? (candidate.category === "box" && candidate.layers != null ? `${candidate.width}×${candidate.depth} · ${candidate.layers} 层`
      : candidate.category === "base" && candidate.figures != null ? `${candidate.figures} 人 · ${candidate.width}×${candidate.depth}` : candidate.size),
    recognition: recognitionFor(model.steps),
    ...(nm.newMouldPieces > 0 ? { newMoulds: nm.newMoulds, newMouldPieces: nm.newMouldPieces } : {}),
    ...(candidate.series === "F" ? { classes41Only: nm.classes41Only } : {}),
    pieces: stats.pieces, steps: stats.steps, 待实物试拼: true,
    ...(figureFitText && { figureFit: figureFitText }),
    ...(magnet && { magnetLocation: `面对背墙外侧，从右往左数第 ${magnet.x + 1}–${magnet.x + magnet.widthStuds} 列，从底面向上数第 ${magnet.layer + 1}–${magnet.layer + magnet.heightPlates} 层板。` }),
    ...(candidate.category === "box" && candidate.style === "divider" && {
      cavityNote: "宽和深按两侧内壁之间的距离计算，隔板占用部分空间。",
    }),
    colourPolicy,
  };
  return { metadata, entry: { ...metadata, placements: model.steps, partsList, stats } };
}

export function partsCSV(parts: ReturnType<typeof libraryEntry>["entry"]["partsList"], catalogue: Catalogue): string {
  const rows = parts.map(p => [catalogue.parts.get(p.part)!.ldraw.replace(/\.dat$/, ""), p.colour, p.count,
    p.colourImportant ? "是" : "否", p.allowSplit ? "是" : "否"].join(","));
  return "\uFEFF" + ["LDraw编号,颜色编号,数量,颜色是否重要,是否允许拆分", ...rows].join("\r\n") + "\r\n";
}
