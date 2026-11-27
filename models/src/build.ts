// Generate models/fixed/<id>.json from models/src/designs.ts, check each with core checkModel.
//   npx tsx models/src/build.ts            (writes all designs that pass; prints a table)
//   npx tsx models/src/build.ts --only=duck-small,pig
import fs from "node:fs";
import path from "node:path";
import { designs } from "./designs";
import { DROPPED } from "./dropped";
import { catalogue, check, root, standsOnTable, toModel } from "./lib";

const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7).split(",");
const outDir = path.join(root, "models/fixed");
fs.mkdirSync(outDir, { recursive: true });

// core pile: the most common moulds most kids' piles contain
export const CORE_PILE = new Set(["3001", "3003", "3004", "3005", "3010", "3020", "3022", "3023", "3024", "3710", "6141", "3039", "3040", "3069", "3070", "54200", "98138", "3068"]);

let fails = 0;
const ids = new Set<string>();
const rows: string[] = [];
for (const d of designs) {
  if (only && !only.includes(d.id)) continue;
  if (ids.has(d.id)) throw new Error(`duplicate id ${d.id}`);
  ids.add(d.id);
  const file = path.join(outDir, `${d.id}.json`);
  if (DROPPED[d.id]) {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    continue;
  }
  let model;
  try {
    model = toModel(d);
  } catch (e) {
    fails++;
    console.log(`${d.id}: STEPPER ${(e as Error).message}`);
    continue;
  }
  const r = check(model);
  const st = standsOnTable(d.pieces);
  const parts = d.pieces.map((q) => q.part);
  const moulds = new Set(parts);
  const rare = parts.filter((id) => (catalogue.parts.get(id)!.rank ?? 999) > 100).length;
  const nonCore = [...moulds].filter((m) => !CORE_PILE.has(m));
  const problems = [...r.errors.map((e) => `${e.code}: ${e.message}`)];
  if (!st.ok) problems.push(`unstable: centre of mass ${st.com.map((v) => v.toFixed(2))} outside table support`);
  if (rare > 3) problems.push(`${rare} pieces of rank > 100`);
  if (parts.length < 8 || parts.length > 40) problems.push(`${parts.length} pieces (need 8–40)`);
  if (problems.length) {
    fails++;
    console.log(`${d.id}: FAIL\n  ` + problems.join("\n  "));
    if (fs.existsSync(file)) fs.unlinkSync(file);
    continue;
  }
  fs.writeFileSync(file, JSON.stringify(model, null, 1).replace(/\{\n\s+/g, "{").replace(/,\n\s+"/g, ', "').replace(/\n\s+\}/g, "}") + "\n");
  rows.push(
    [d.id, d.name, d.theme, parts.length, model.steps.length, model.difficulty, moulds.size, rare, nonCore.length ? nonCore.join(" ") : "core-only"].join("\t"),
  );
}
console.log(["id", "name", "theme", "pieces", "steps", "diff", "moulds", "rank>100", "non-core moulds"].join("\t"));
for (const r of rows) console.log(r);
console.log(`${rows.length} written, ${fails} failing`);
if (fails) process.exitCode = 1;
