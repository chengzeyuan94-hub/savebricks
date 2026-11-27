// How many plan cards does the list show for random small inventories?
// Usage: npx tsx --tsconfig web/tsconfig.json e2e/plan-counts.ts [trials]
import fs from "node:fs";
import { makeCatalogue } from "../core/types";
import { normaliseLibrary, recommend } from "../web/src/recommend";

const read = (p: string) => JSON.parse(fs.readFileSync(p, "utf8"));
const cat = makeCatalogue(read("web/public/catalog/parts.json"), read("web/public/catalog/colours.json"));
const lib = normaliseLibrary(read("web/public/library/index.json"), read("web/public/library/adaptive.json"));
const trials = Number(process.argv[2] ?? 10);

// "common bricks": the 24 lowest-rank moulds of the catalogue, weighted by 1/sqrt(rank)
const common = [...cat.partList].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999)).slice(0, 24);
const weights = common.map((p) => 1 / Math.sqrt(p.rank ?? 100));
const colours = [4, 14, 1, 15, 0, 2, 71, 72, 25, 19].filter((c) => cat.colours.has(c));
let seed = 12345;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const pickPart = () => {
  let r = rand() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < common.length; i++) if ((r -= weights[i]) <= 0) return common[i].id;
  return common[0].id;
};

console.log(`library: ${lib.models.length} fixed models, ${lib.families.length} adaptive families; ${trials} trials per size`);
console.log("size | readyFixed readyAdaptive almostFixed almostAdaptive fillUp | cards (min/avg) | trials with ready+almost <3 | dup families | ms (avg)");
for (const n of [8, 15, 30, 60]) {
  const agg = { rf: 0, ra: 0, al: 0, alf: 0, cl: 0, min: Infinity, sum: 0, under3: 0, dup: 0, ms: 0 };
  for (let t = 0; t < trials; t++) {
    const m = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      const k = `${pickPart()}|${colours[Math.floor(rand() * colours.length)]}`;
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    const inv = [...m].map(([k, count]) => ({ part: k.split("|")[0], colour: Number(k.split("|")[1]), count }));
    const t0 = performance.now();
    const r = recommend(inv, lib, cat);
    agg.ms += performance.now() - t0;
    const rf = r.ready.filter((p) => !p.match.adaptive).length, ra = r.ready.length - rf;
    const cards = r.ready.length + r.almost.length + r.closest.length;
    const fams = [...r.ready, ...r.almost, ...r.closest].filter((p) => p.match.adaptive).map((p) => p.match.family);
    agg.dup += fams.length - new Set(fams).size;
    agg.rf += rf; agg.ra += ra; agg.al += r.almost.length; agg.alf += r.almost.filter((p) => !p.match.adaptive).length; agg.cl += r.closest.length;
    agg.min = Math.min(agg.min, cards); agg.sum += cards;
    if (r.ready.length + r.almost.length < 3) agg.under3++;
  }
  const f = (x: number) => (x / trials).toFixed(1);
  console.log(`${String(n).padStart(4)} | ${f(agg.rf).padStart(10)} ${f(agg.ra).padStart(13)} ${f(agg.alf).padStart(11)} ${f(agg.al - agg.alf).padStart(14)} ${f(agg.cl).padStart(7)} | ${agg.min} / ${f(agg.sum)} | ${agg.under3} | ${agg.dup} | ${f(agg.ms)}`);
}
