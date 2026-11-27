// Plan counts per group for the recorded real recogniser responses (evidence/real/recognize-0N-r1.json)
// in three cases: (a) confident bricks only, (b) + the first uncertain item confirmed (what the
// results screen's first card does: a group "是" or a single brick's first candidate),
// (c) + "不确定的都按第一个猜测算". Usage: npx tsx --tsconfig web/tsconfig.json e2e/real-fixture-plans.ts
import fs from "node:fs";
import { makeCatalogue } from "../core/types";
import { normaliseLibrary, recommend } from "../web/src/recommend";
import { groupUncertain } from "../web/src/uncertain";
import type { Detection, InventoryItem } from "../web/src/types";

const read = (p: string) => JSON.parse(fs.readFileSync(p, "utf8"));
const cat = makeCatalogue(read("web/public/catalog/parts.json"), read("web/public/catalog/colours.json"));
const lib = normaliseLibrary(read("web/public/library/index.json"), read("web/public/library/adaptive.json"));

const inv = (dets: { part: string; colour: number }[]): InventoryItem[] => {
  const m = new Map<string, InventoryItem>();
  for (const d of dets) {
    const k = `${d.part}|${d.colour}`;
    const e = m.get(k) ?? { part: d.part, colour: d.colour, count: 0 };
    e.count++;
    m.set(k, e);
  }
  return [...m.values()];
};

const lines: string[] = [];
const log = (s: string) => (console.log(s), lines.push(s));
log(`library: ${lib.models.length} fixed models, ${lib.families.length} adaptive families`);
log("fixture case                 bricks | readyFixed readyAdaptive almostFixed almostAdaptive fillUp | ready+almost | first ready / first card");
for (const n of ["01", "02", "03"]) {
  const rec = read(`evidence/real/recognize-${n}-r1.json`);
  const dets: Detection[] = rec.detections;
  const confident = dets.filter((d) => d.part !== "other" && !d.uncertain);
  const unsure = dets.filter((d) => d.part !== "other" && d.uncertain).map((det) => ({ det, part: det.part, colour: det.colour }));
  const items = groupUncertain(unsure);
  const first = items[0];
  const firstPart = first && first.members.length === 1 ? (first.members[0].det.candidates.find((c) => c.part !== "other")?.part ?? first.part) : first?.part;
  const cases: [string, { part: string; colour: number }[]][] = [
    ["a confident only", confident],
    [`b + first (${first ? `${first.members.length}× ${firstPart}/${first.colour}` : "none"})`, [...confident, ...(first ? first.members.map((m) => ({ part: firstPart!, colour: m.colour })) : [])]],
    ["c all top guesses", [...confident, ...unsure]],
  ];
  log(`${n}: ${dets.length} detections · other ${dets.filter((d) => d.part === "other").length} · uncertain ${unsure.length} (${items.length} groups) · confident ${confident.length}`);
  for (const [name, list] of cases) {
    const r = recommend(inv(list), lib, cat);
    const rf = r.ready.filter((p) => !p.match.adaptive).length;
    const af = r.almost.filter((p) => !p.match.adaptive).length;
    const firstCard = r.ready[0] ?? r.almost[0] ?? r.closest[0];
    log(
      `   ${name.padEnd(26)} ${String(list.length).padStart(5)} | ${String(rf).padStart(10)} ${String(r.ready.length - rf).padStart(13)} ${String(af).padStart(11)} ${String(r.almost.length - af).padStart(14)} ${String(r.closest.length).padStart(6)} | ${String(r.ready.length + r.almost.length).padStart(12)} | ${firstCard ? `${firstCard.name}${firstCard.label ? " " + firstCard.label : ""} (${firstCard.match.pieces} 块, 缺 ${firstCard.match.missingCount})` : "-"}`,
    );
  }
}
fs.writeFileSync("evidence/web/real-fixture-plan-counts.txt", lines.join("\n") + "\n");
