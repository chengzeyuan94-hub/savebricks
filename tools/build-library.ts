// Build the web model library: checks every fixed model, writes web/public/library/* and copies
// the catalogue to web/public/catalog/. Run: npx tsx tools/build-library.ts [--allow-fail]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkModel } from "../core/checker";
import { compileToLDraw } from "../core/compiler";
import { expandFamily } from "../core/shapes";
import { tileShape, TILER_BRICKS, TILER_PLATES } from "../core/tiler";
import { makeCatalogue, type AdaptiveFamily, type Model } from "../core/types";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const allowFail = process.argv.includes("--allow-fail");
const readJson = (p: string) => JSON.parse(fs.readFileSync(p, "utf8"));
const listJson = (dir: string) =>
  fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => path.join(dir, f)) : [];

const partsPath = path.join(root, "catalog/parts.json");
const coloursPath = path.join(root, "catalog/colours.json");
const partsJson = readJson(partsPath);
const coloursJson = readJson(coloursPath);
const cat = makeCatalogue(partsJson, coloursJson);

const outDir = path.join(root, "web/public/library");
const ldrDir = path.join(outDir, "ldr");
fs.mkdirSync(ldrDir, { recursive: true });

const pad = (s: string | number, n: number) => {
  const str = String(s);
  // CJK characters take two columns
  const w = [...str].reduce((a, c) => a + (c.charCodeAt(0) > 0x2e80 ? 2 : 1), 0);
  return str + " ".repeat(Math.max(1, n - w));
};

const entries: unknown[] = [];
const ids = new Set<string>();
let failures = 0;
console.log(pad("id", 28) + pad("name", 16) + pad("pieces", 8) + pad("steps", 7) + "result");
for (const file of listJson(path.join(root, "models/fixed"))) {
  let model: Model;
  try {
    model = readJson(file);
  } catch (e) {
    failures++;
    console.log(pad(path.basename(file), 28) + `FAIL invalid JSON: ${(e as Error).message}`);
    continue;
  }
  const problems: string[] = [];
  if (!model.id || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(model.id)) problems.push(`bad id "${model.id}"`);
  if (ids.has(model.id)) problems.push(`duplicate id "${model.id}"`);
  if (path.basename(file, ".json") !== model.id) problems.push(`file name ≠ id`);
  const r = checkModel(model, cat);
  const pieces = r.stats.pieces;
  const ok = r.ok && problems.length === 0;
  const msg = [...problems, ...r.errors.map((e) => `${e.code}: ${e.message}`)];
  console.log(
    pad(model.id, 28) + pad(model.name ?? "", 16) + pad(pieces, 8) + pad(r.stats.steps, 7) + (ok ? "ok" : "FAIL " + msg.slice(0, 3).join(" | ") + (msg.length > 3 ? ` (+${msg.length - 3})` : "")),
  );
  if (!ok) {
    failures++;
    continue;
  }
  ids.add(model.id);
  fs.writeFileSync(path.join(ldrDir, `${model.id}.ldr`), compileToLDraw(model, cat));
  const counts = new Map<string, { part: string; colour: number | "any"; count: number }>();
  for (const p of model.steps.flat()) {
    const k = `${p.part}|${p.colour}`;
    const c = counts.get(k);
    if (c) c.count++;
    else counts.set(k, { part: p.part, colour: p.colour, count: 1 });
  }
  entries.push({
    id: model.id,
    name: model.name,
    theme: model.theme ?? "",
    difficulty: model.difficulty ?? 1,
    pieces,
    steps: r.stats.steps,
    ldr: `ldr/${model.id}.ldr`,
    placements: model.steps,
    partsList: [...counts.values()].sort((a, b) => b.count - a.count || (a.part < b.part ? -1 : 1)),
    stats: r.stats,
  });
}

// remove stale .ldr files of models that are no longer in the library
for (const f of fs.readdirSync(ldrDir)) if (f.endsWith(".ldr") && !ids.has(f.slice(0, -4))) fs.unlinkSync(path.join(ldrDir, f));

fs.writeFileSync(path.join(outDir, "index.json"), JSON.stringify({ version: 1, models: entries }, null, 1) + "\n");

// adaptive families: expand parametric sources; keep only variants that tile (strict checker)
// with a generous inventory; write the expanded families to adaptive.json
const families: AdaptiveFamily[] = [];
const plenty = [...TILER_BRICKS, ...TILER_PLATES].filter((id) => cat.parts.has(id)).map((part) => ({ part, colour: 71, count: 40 }));
console.log("\nadaptive families (every variant tiled with 40 of every tiler mould, strict checker):");
for (const file of listJson(path.join(root, "models/adaptive"))) {
  let fam: AdaptiveFamily;
  try {
    fam = expandFamily(readJson(file));
  } catch (e) {
    failures++;
    console.log(pad(path.basename(file), 28) + `FAIL ${(e as Error).message}`);
    continue;
  }
  const kept: AdaptiveFamily["variants"] = [];
  const dropped: string[] = [];
  let pieces: number[] = [];
  for (const v of fam.variants) {
    const t = tileShape(v, plenty, cat);
    if (t.ok && checkModel(t.model, cat).ok) {
      kept.push(v);
      pieces.push(t.model.steps.flat().length);
    } else dropped.push(v.id.slice(fam.id.length + 1));
  }
  pieces = pieces.sort((a, b) => a - b);
  console.log(
    pad(fam.id, 28) + pad(fam.name, 16) + pad(`${kept.length}/${fam.variants.length} variants`, 18) +
      (kept.length ? `pieces ${pieces[0]}–${pieces[pieces.length - 1]}` : "FAIL no tileable variant") +
      (dropped.length ? `; dropped (cannot tile even with plenty): ${dropped.join(", ")}` : ""),
  );
  if (!kept.length) failures++;
  else families.push({ ...fam, variants: kept });
}
fs.writeFileSync(path.join(outDir, "adaptive.json"), JSON.stringify({ version: 2, families }) + "\n");

const catOut = path.join(root, "web/public/catalog");
fs.mkdirSync(catOut, { recursive: true });
fs.copyFileSync(partsPath, path.join(catOut, "parts.json"));
fs.copyFileSync(coloursPath, path.join(catOut, "colours.json"));

console.log(`\nwrote ${path.relative(root, outDir)}/index.json (${entries.length} models), ${families.length} adaptive families (${families.reduce((n, f) => n + f.variants.length, 0)} variants), catalogue copy`);
if (failures) {
  console.log(`${failures} failure(s)${allowFail ? " (ignored: --allow-fail)" : ""}`);
  if (!allowFail) process.exit(1);
}
