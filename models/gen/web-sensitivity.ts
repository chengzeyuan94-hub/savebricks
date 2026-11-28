import { makeStock } from "../../core/assign";
import { compileWebDemand, matchWeb } from "../../core/web-match";
import { createPileRow, currentLibrary, recordPile, sensitivity, v8Library } from "./pile-report";
import { buckets, retention, scenarioPiles, seed } from "./pile-scenarios";
import { recognitionFor } from "./recognition";

/** Keep historical metrics on their original roster. Only the web row can benefit from additions. */
export function webSensitivity(initial = seed) {
  const library = currentLibrary();
  const legacy = sensitivity("v8", initial);
  const oldIds = new Set(v8Library(library).models.map(model => model.id));
  const candidates = library.models.filter(model => recognitionFor(model.steps) === "mvp23").map(model => {
    if (!model.colourPolicy) throw new Error("发布图纸缺少颜色规则：" + model.id);
    return { id: model.id, pieces: model.steps.flat().length, demand: compileWebDemand(model, model.colourPolicy) };
  });
  const rows = [...legacy.rows];
  const webBefore = [];
  for (const distribution of ["independent", "sets"] as const) {
    const piles = scenarioPiles(distribution, initial);
    for (const keep of retention) for (const range of buckets) {
      const before = createPileRow(distribution, keep, "web", range);
      const after = createPileRow(distribution, keep, "web", range);
      for (const pile of piles) {
        if (pile.n < range[0] || pile.n > range[1]) continue;
        const inventory = pile.inventories[keep];
        const stock = makeStock(inventory);
        const recognized = inventory.reduce((count, item) => count + item.count, 0);
        const options = candidates.map(({ id, pieces, demand }) => ({ id, pieces, missing: matchWeb(demand, stock).missingCount }));
        recordPile(before, pile.n, recognized, options.filter(option => oldIds.has(option.id)));
        recordPile(after, pile.n, recognized, options);
      }
      rows.push(after);
      webBefore.push(before);
    }
  }
  return { ...legacy, edition: "v9", libraryCount: library.libraryCount, mvpModels: candidates.length,
    legacyLibraryCount: legacy.libraryCount, legacyMvpModels: legacy.mvpModels,
    addedMvpIds: candidates.filter(model => !oldIds.has(model.id)).map(model => model.id), rows, webBefore };
}
