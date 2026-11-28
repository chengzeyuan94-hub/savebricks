// Use the original fixed-library authoring and auto-stepper, without rewriting its 56 source files.
import { expansionDesigns, handfulDesigns } from "../src/designs";
import { v9HandfulDesigns } from "./v9-miniatures";
import { standsOnTable, toModel } from "../src/lib";
import { checkModel } from "../../core/checker";
import type { Catalogue } from "../../core/types";
import type { UtilityCandidate } from "../../core/generators/types";

const bands = {
  standard: { variantLabel: "方块造型", maxPieces: 30 },
  pocket: { variantLabel: "口袋款", maxPieces: 8 },
  handful: { variantLabel: "小堆款", maxPieces: 15 },
};

export function miniatureCandidates(catalogue: Catalogue): UtilityCandidate[] {
  return [...expansionDesigns, ...handfulDesigns, ...v9HandfulDesigns].map(design => {
    const model = toModel(design);
    const { stats } = checkModel(model, catalogue);
    if (!standsOnTable(design.pieces).ok) throw new RangeError(design.id + " 重心超出底面");
    const bounds = stats.bounds!;
    const rewrite = model.id.endsWith("-mvp");
    const size = rewrite ? "standard" : model.id.startsWith("handful-") ? "handful" : "pocket";
    const band = bands[size];
    return { model, category: "mini", style: model.id, variant: "block", series: "E",
      variantLabel: band.variantLabel, family: rewrite ? model.id.slice(0, -4) : model.id,
      size, width: bounds.maxX - bounds.minX + 1, depth: bounds.maxZ - bounds.minZ + 1, maxPieces: band.maxPieces,
      features: { source: rewrite ? model.id.slice(0, -4) : "原创" } };
  });
}
