// Run with --home-inventory=<reviewed aggregate JSON> or use the default IMG_7618 handoff.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeStock } from "../../core/assign";
import type { ColourPolicy } from "../../core/colour-policy";
import { compilePrd5, matchPrd5 } from "../../core/prd5-match";
import type { InventoryItem, MissingItem, Model } from "../../core/types";
import { catalogue, root } from "../src/lib";
import { readHomeInventory, type HomeInventory } from "./home-piles";
import { currentLibrary } from "./pile-report";
import { recognitionFor } from "./recognition";

interface PublishedModel extends Model { colourPolicy?: ColourPolicy }
type MouldGap = Pick<MissingItem, "part" | "count">;
function missingByMould(requirements: MouldGap[][]) {
  const totals = new Map<string, { part: string; drawings: number; missingPieces: number }>();
  for (const missing of requirements) {
    const seen = new Set<string>();
    for (const { part, count } of missing) {
      const row = totals.get(part) ?? { part, drawings: 0, missingPieces: 0 };
      row.missingPieces += count;
      if (!seen.has(part)) row.drawings++;
      totals.set(part, row);
      seen.add(part);
    }
  }
  return [...totals.values()].sort((a,b) => b.drawings-a.drawings || b.missingPieces-a.missingPieces || a.part.localeCompare(b.part));
}

function totalByPart(rows: InventoryItem[]) {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.part, (counts.get(row.part) ?? 0) + row.count);
  return counts;
}

export function calibrateHome(home: HomeInventory, models: PublishedModel[]) {
  const stock = makeStock(home.inventory);
  const byPart = totalByPart(home.inventory);
  const foreign = home.inventory.filter(item => !catalogue.colours.has(item.colour));
  const foreignByPart = totalByPart(foreign);
  const rows = models.filter(m => recognitionFor(m.steps) === "mvp23").map(model => {
    if (!model.colourPolicy) throw new Error("图纸缺少颜色策略：" + model.id);
    const result = matchPrd5(compilePrd5(model, model.colourPolicy), stock);
    const fixedByPart = totalByPart(result.fixedMissing);
    // The same physical off-palette brick can explain at most one missing fixed-colour position.
    // Report this per drawing, independently of any use of those pieces in flexible regions.
    let offPaletteAtFixed = 0;
    for (const [part, missing] of fixedByPart) offPaletteAtFixed += Math.min(missing, foreignByPart.get(part) ?? 0);
    const need = new Map<string, number>();
    for (const p of model.steps.flat()) need.set(p.part, (need.get(p.part) ?? 0) + 1);
    const shapeMissing = [...need].map(([part, count]) => ({ part, count: count - (byPart.get(part) ?? 0) }))
      .filter(r => r.count > 0);
    const shapeMissingCount = shapeMissing.reduce((n, r) => n + r.count, 0);
    return { id: model.id, name: model.name, pieces: model.steps.flat().length,
      missingCount: result.missingCount, missing: result.missing, fixedMissing: result.fixedMissing, offPaletteAtFixed,
      shapeMissing, shapeMissingCount, extraForColour: result.missingCount - shapeMissingCount };
  }).sort((a,b) => a.missingCount-b.missingCount || b.pieces-a.pieces || a.id.localeCompare(b.id));
  const near = rows.filter(m => m.missingCount === 1 || m.missingCount === 2);
  const pieces = home.inventory.reduce((n, p) => n + p.count, 0);
  const platePieces = home.inventory.filter(p => catalogue.parts.get(p.part)?.h === 1).reduce((n, p) => n+p.count, 0);
  const colourCounts: Record<number, number> = {};
  for (const line of home.inventory) colourCounts[line.colour] = (colourCounts[line.colour] ?? 0) + line.count;
  return {
    source: home.source, sourceSha256: home.sha256, inventory: home.inventory,
    excludedNonTarget: home.excludedNonTarget, excludedUnsure: home.excludedUnsure,
    pieces, platePieces, brickPieces: pieces-platePieces,
    mouldCounts: Object.fromEntries(byPart), colourCounts,
    offPalettePieces: foreign.reduce((n,p) => n+p.count,0), offPaletteInventory: foreign,
    drawingsWithFixedGapAndOffPaletteStock: rows.filter(m => m.offPaletteAtFixed > 0).length,
    acrossDrawingFixedGapsWithOffPaletteStock: rows.reduce((n, m) => n + m.offPaletteAtFixed, 0),
    mvpDrawings: rows.length, buildable: rows.filter(m => m.missingCount === 0).map(m => m.id),
    missingOneOrTwo: near.map(m => m.id), withinTwo: rows.filter(m => m.missingCount <= 2).map(m => m.id),
    frequentMissingNear: missingByMould(near.map(m => m.missing)), frequentMissingAll: missingByMould(rows.map(m => m.missing)),
    frequentShapeShortagesNear: missingByMould(near.map(m => m.shapeMissing)),
    frequentShapeShortagesAll: missingByMould(rows.map(m => m.shapeMissing)), drawings: rows,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = process.argv.find(a => a.startsWith("--home-inventory="))?.slice("--home-inventory=".length);
  const home = readHomeInventory(file);
  if (!home) {
    console.log("等待以 IMG_7618 为准的整堆人工清单。可用 --home-inventory=<路径> 指定交付文件。");
  } else {
    const report = calibrateHome(home, currentLibrary().models);
    console.log(JSON.stringify(report, null, 2));
    if (process.argv.includes("--save")) {
      const dir = path.join(root, "evidence/gen/v8");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "home-calibration.json"), JSON.stringify(report, null, 2) + "\n");
    }
  }
}
