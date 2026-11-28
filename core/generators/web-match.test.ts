import path from "node:path";
import { tsImport } from "tsx/esm/api";
import { expect, it } from "vitest";
import { currentLibrary } from "../../models/gen/pile-report";
import { scenarioPiles } from "../../models/gen/pile-scenarios";
import { catalogue, root } from "../../models/src/lib";
import { makeStock } from "../assign";
import type { Catalogue, InventoryItem, Model, Placement } from "../types";
import { compileWebDemand, matchWeb } from "../web-match";

it("同模具关键色与实物缺口重合时只补一次，其他位置可以混色", () => {
  const piece = (part: string, colour: number): Placement => ({ part, colour, x: 0, z: 0, layer: 0, rot: 0 });
  const steps = [[piece("3004", 0), piece("3004", 0), piece("3004", 14), piece("3004", 14), piece("3020", 4)]];
  const demand = compileWebDemand({ steps }, {
    regions: { eye: { colourImportant: true }, body: { colourImportant: false } },
    placementRegions: [["eye", "eye", "body", "body", "body"]],
  });
  const stock = makeStock([{ part: "3004", colour: 4, count: 3 }]);
  expect(matchWeb(demand, stock)).toEqual({
    shapeMissingCount: 2, missingCount: 3, parts: [
      { part: "3004", shapeMissing: 1, fixedMissing: [{ part: "3004", colour: 0, count: 2 }], missing: 2 },
      { part: "3020", shapeMissing: 1, fixedMissing: [], missing: 1 },
    ],
  });
  const mixed = makeStock([
    { part: "3004", colour: 0, count: 2 }, { part: "3004", colour: 191, count: 1 },
    { part: "3004", colour: 212, count: 1 }, { part: "3020", colour: 15, count: 1 },
  ]);
  expect(matchWeb(demand, mixed).missingCount).toBe(0);
});

// The app resolves @core imports through web/tsconfig.json. Load its actual
// recommendation entry point under that same configuration, without a web server.
interface WebPlan {
  model: Model;
  colourStatus: "ready" | "alternate" | "missing";
  confirmationMissing: InventoryItem[];
}
type WebRecommend = (inv: InventoryItem[], library: { models: Model[]; families: [] },
                     cat: Catalogue) => { all: WebPlan[] };

it("发布库全部图纸在固定库存下逐张复现网页绿标和达到绿标的缺件数", async () => {
  const { recommend }: { recommend: WebRecommend } = await tsImport("../../web/src/recommend.ts", {
    parentURL: import.meta.url, tsconfig: path.join(root, "web/tsconfig.json"),
  });
  const { models } = currentLibrary();
  expect(models.length).toBeGreaterThanOrEqual(180);
  const compiled = new Map(models.map(model => [model.id, compileWebDemand(model, model.colourPolicy!)]));
  const independent = scenarioPiles("independent", 20261128);
  const sets = scenarioPiles("sets", 20261128);
  const inventories: InventoryItem[][] = [
    [], independent[3].inventories[1], independent[109].inventories[0.7], independent[212].inventories[0.5],
    sets[9].inventories[1], sets[129].inventories[0.7], sets[209].inventories[0.5],
    catalogue.partList.map(p => ({ part: p.id, colour: 191, count: 100 })),
    catalogue.partList.flatMap(p => catalogue.colourList.map(c => ({ part: p.id, colour: c.code, count: 100 }))),
  ];
  const seen = new Set<WebPlan["colourStatus"]>();
  for (const [i, inventory] of inventories.entries()) {
    const stock = makeStock(inventory);
    const { all } = recommend(inventory, { models, families: [] }, catalogue);
    expect(new Set(all.map(p => p.model.id))).toEqual(new Set(compiled.keys()));
    for (const plan of all) {
      const webGap = plan.confirmationMissing.reduce((n, line) => n + line.count, 0);
      const gap = matchWeb(compiled.get(plan.model.id)!, stock).missingCount;
      const context = `inventory=${i}, model=${plan.model.id}`;
      expect(gap, context).toBe(webGap);
      expect(gap === 0, context).toBe(plan.colourStatus === "ready");
      seen.add(plan.colourStatus);
    }
  }
  expect(seen).toEqual(new Set(["ready", "alternate", "missing"]));
});
