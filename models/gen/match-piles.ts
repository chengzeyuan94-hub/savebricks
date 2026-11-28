// Print the three fixed inventories and the per-design shortage matrix for PROGRESS.md.
import fs from "node:fs";
import path from "node:path";
import { matchLibrary } from "../../core/matcher";
import type { Model, Placement } from "../../core/types";
import { catalogue, root } from "../src/lib";
import { piles } from "./piles";

const index = JSON.parse(fs.readFileSync(path.join(root, "web/public/library/index.json"), "utf8"));
const models: Model[] = index.models.filter((m: { category: string }) => m.category === "box" || m.category === "base")
  .map((m: Model & { placements: Placement[][] }) => ({ ...m, steps: m.placements }));
const matrices = piles.map(({ name, inventory }) => {
  const results = matchLibrary(inventory, models, catalogue);
  const total = inventory.reduce((sum, i) => sum + i.count, 0);
  console.log(`- ${name} ${total} 件。模具/颜色×数量为 ${inventory.map(i => i.part + "/" + i.colour + "×" + i.count).join("、")}。能拼 ${results.filter(r => r.buildable).length} 张，差 1–3 件 ${results.filter(r => r.nearlyBuildable).length} 张。`);
  return new Map(results.map(r => [r.modelId, r.missingCount]));
});
console.log("\n| 图纸 | 件数 | 步数 | 小堆 | 中堆 | 板多砖少 |\n|---|---:|---:|---:|---:|---:|");
for (const m of models) {
  const missing = matrices.map(matrix => matrix.get(m.id) || "能拼");
  const link = `[${m.name}](web/public/library/${m.id}/${m.id}.json)`;
  console.log("| " + [link, m.steps.flat().length, m.steps.length, ...missing].join(" | ") + " |");
}
