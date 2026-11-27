// Library statistics for the report: per-model table, core-pile sharing, and how many fixed
// models a few ordinary piles unlock (core matcher, colours substituted per region).
//   npx tsx models/src/stats.ts
import fs from "node:fs";
import path from "node:path";
import { matchLibrary } from "../../core/matcher";
import type { InventoryItem, Model } from "../../core/types";
import { catalogue, root } from "./lib";

export const CORE_PILE = ["3001", "3003", "3004", "3005", "3010", "3020", "3022", "3023", "3024", "3710", "6141", "3039", "3040", "3069", "3070", "54200", "98138", "3068"];
const core = new Set(CORE_PILE);
// "common" moulds: every catalogue mould of rank ≤ 35 plus the two classic slopes
export const COMMON = new Set([...catalogue.partList.filter((p) => (p.rank ?? 999) <= 35).map((p) => p.id), "3039", "3040"]);
const dir = path.join(root, "models/fixed");
const models: Model[] = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));

console.log("| id | 名称 | theme | pieces | steps | difficulty | moulds | core-pile pieces |");
console.log("|---|---|---|---|---|---|---|---|");
let coreOnly = 0, core80 = 0, under20 = 0, commonOnly = 0;
const themes = new Map<string, number>();
const mouldUse = new Map<string, number>();
for (const m of models) {
  const ps = m.steps.flat();
  const moulds = new Set(ps.map((q) => q.part));
  for (const id of moulds) mouldUse.set(id, (mouldUse.get(id) ?? 0) + 1);
  const c = ps.filter((q) => core.has(q.part)).length;
  if (c === ps.length) coreOnly++;
  if (ps.every((q) => COMMON.has(q.part))) commonOnly++;
  if (c / ps.length >= 0.8) core80++;
  if (ps.length < 20) under20++;
  themes.set(m.theme ?? "", (themes.get(m.theme ?? "") ?? 0) + 1);
  console.log(`| ${m.id} | ${m.name} | ${m.theme} | ${ps.length} | ${m.steps.length} | ${m.difficulty} | ${moulds.size} | ${c}/${ps.length} |`);
}
console.log(`\nmodels ${models.length}; under 20 pieces ${under20}; 20+ pieces ${models.length - under20}`);
console.log("themes", Object.fromEntries(themes));
console.log(`core pile = ${CORE_PILE.length} moulds (${CORE_PILE.join(" ")})`);
console.log(`models built only from core-pile moulds: ${coreOnly}; models with ≥ 80% core-pile pieces: ${core80}`);
console.log(`common moulds (rank ≤ 35 + 3039 + 3040) = ${COMMON.size}; models built only from common moulds: ${commonOnly}`);
console.log("models per mould (top 15):", [...mouldUse].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([id, n]) => `${id}(${catalogue.parts.get(id)!.name_zh})×${n}`).join(", "));

const colours = [4, 14, 1, 15, 2, 0, 25, 71];
function pile(counts: Record<string, number>): InventoryItem[] {
  const inv: InventoryItem[] = [];
  let k = 0;
  for (const [part, n] of Object.entries(counts)) for (let i = 0; i < n; i++) inv.push({ part, colour: colours[k++ % colours.length], count: 1 });
  return inv;
}
const piles: Record<string, Record<string, number>> = {
  "core pile ~100 (core moulds only)": { "3001": 6, "3003": 6, "3004": 10, "3005": 8, "3010": 4, "3020": 4, "3022": 6, "3023": 10, "3024": 8, "3710": 4, "6141": 10, "3039": 4, "3040": 6, "3069": 6, "3070": 4, "54200": 4, "98138": 2, "3068": 2 },
  "common pile ~150 (rank ≤ 35 moulds + 2 slopes)": { "3001": 8, "3003": 8, "3004": 12, "3005": 10, "3010": 4, "3020": 6, "3022": 6, "3023": 12, "3024": 8, "3710": 4, "6141": 12, "3039": 6, "3040": 6, "3069": 6, "3070": 4, "54200": 6, "98138": 2, "3068": 2,
    "3795": 4, "3062": 6, "3021": 3, "3623": 2, "3666": 2, "2431": 2, "85984": 4, "2420": 2, "15068": 4, "87079": 2, "4032": 2 },
  "core pile ~60": { "3001": 4, "3003": 4, "3004": 6, "3005": 6, "3020": 2, "3022": 4, "3023": 6, "3024": 4, "6141": 8, "3039": 4, "3040": 4, "3069": 4, "54200": 4 },
};
for (const [name, counts] of Object.entries(piles)) {
  const inv = pile(counts);
  const res = matchLibrary(inv, models, catalogue).filter((r) => !r.adaptive);
  const ok = res.filter((r) => r.buildable).map((r) => r.modelId);
  const near = res.filter((r) => r.nearlyBuildable).map((r) => `${r.modelId}(${r.missing.map((x) => `${x.part}×${x.count}`).join("+")})`);
  console.log(`\n${name}: ${inv.length} pieces → buildable ${ok.length}: ${ok.join(", ")}; 只差 1–3 件 ${near.length}: ${near.join(", ")}`);
}
