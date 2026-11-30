// Check the released files as well as the in-memory generator results.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { compileToLDraw } from "../compiler";
import appendixC from "../../catalog/classes-23.json";
import { checkLibraryCandidate } from "../library-checks";
import { catalogue, root } from "../../models/src/lib";
import { selectDesigns } from "../../models/gen/selection";
import { libraryEntry, partsCSV } from "../../models/gen/entries";

const library = path.join(root, "web/public/library");
const index = JSON.parse(fs.readFileSync(path.join(library, "index.json"), "utf8"));
const published = new Map<string, ReturnType<typeof libraryEntry>["entry"]>(
  index.models.map((entry: { id: string }) => [entry.id, entry]));
const { selected } = selectDesigns(catalogue);

describe("published generator library", () => {
  it("offers five styles per size and preserves every original model and LDraw file", () => {
    expect(published.size).toBe(index.models.length);
    expect(selected.filter(r => !r.candidate.series)).toHaveLength(25);
    for (const size of ["small", "medium", "large", "A", "B"]) {
      expect(new Set(selected.filter(r => !r.candidate.series && r.candidate.size === size).map(r => r.candidate.style)).size).toBe(5);
    }
    const sources = path.join(root, "models/fixed");
    for (const file of fs.readdirSync(sources).filter(f => f.endsWith(".json"))) {
      const model = JSON.parse(fs.readFileSync(path.join(sources, file), "utf8"));
      const entry = published.get(model.id)!;
      expect(entry.placements).toEqual(model.steps);
      expect(fs.readFileSync(path.join(library, entry.ldr), "utf8")).toBe(compileToLDraw(model, catalogue));
    }
  });

  it("meets the released MVP catalogue targets, counting each mould once per drawing", () => {
    const allowed = new Set(appendixC.classes);
    const coverage = new Map(appendixC.classes.map(id => [id, 0]));
    let mvp = 0, small = 0;
    for (const entry of published.values()) {
      const parts = entry.placements.flat().map(p => p.part);
      const outside = parts.filter(id => !allowed.has(id));
      expect(entry.recognition, entry.id).toBe(outside.length <= 3 ? "mvp23" : "full");
      if (entry.series && entry.series !== "F") expect(outside, entry.id).toEqual([]);
      if (entry.recognition !== "mvp23") continue;
      mvp++;
      if (parts.length <= 8) small++;
      for (const part of new Set(parts)) {
        if (allowed.has(part)) coverage.set(part, coverage.get(part)! + 1);
      }
    }
    expect(mvp).toBeGreaterThanOrEqual(120);
    expect(small).toBeGreaterThanOrEqual(8);
    for (const [id, count] of coverage) expect(count, id).toBeGreaterThanOrEqual(5);
  });

  it("indexes the published expansion files under distinguishable family variants", () => {
    const entries = [...published.values()].filter(e => e.series);
    expect(new Set(entries.map(e => e.series))).toEqual(new Set(["A", "B", "C", "D", "E", "F"]));
    const expected = selected.filter(r => r.candidate.series).map(r => r.candidate.model.id);
    expect(entries.map(e => e.id).sort()).toEqual(expected.sort());
    const variants = new Set<string>();
    for (const entry of published.values()) {
      expect(entry.family.trim(), entry.id).not.toBe("");
      expect(entry.variantLabel.trim(), entry.id).not.toBe("");
      const key = entry.family + "/" + entry.variantLabel;
      expect(variants.has(key), key).toBe(false);
      variants.add(key);
    }
    // A revised footprint can acquire a new ID. Its previous four-file directory must not
    // survive publication just because it no longer appears among the selected candidates.
    for (const dir of fs.readdirSync(library, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      const metadata = dir.name + "/" + dir.name + ".json";
      if (fs.existsSync(path.join(library, metadata))) expect(published.get(dir.name)?.metadata).toBe(metadata);
    }
  });

  it("keeps both picture and backing counts in the published colour-sensitive parts lists", () => {
    for (const m of published.values()) {
      if (m.series !== "A") continue;
      const want = new Map<string, number>();
      for (const p of m.placements.flat()) {
        const key = [p.part, p.colour, p.region === "picture"].join("/");
        want.set(key, (want.get(key) ?? 0) + 1);
      }
      const actual = new Map(m.partsList.map(p => [[p.part, p.colour, p.colourImportant].join("/"), p.count]));
      expect(actual, m.id).toEqual(want);
    }
  });

  it.each(selected.map(r => [r.candidate.model.id, r] as const))("%s matches all four files and passes admission", (id, review) => {
    const entry = published.get(id)!;
    const expected = libraryEntry(review);
    expect(entry).toEqual(expected.entry);
    const meta = JSON.parse(fs.readFileSync(path.join(library, entry.metadata), "utf8"));
    expect(meta).toEqual(expected.metadata);
    expect(meta.待实物试拼).toBe(true);
    const model = { ...review.candidate.model, steps: entry.placements };
    expect(checkLibraryCandidate({ ...meta, model }, catalogue).errors).toEqual([]);
    const ldr = fs.readFileSync(path.join(library, entry.ldr), "utf8");
    expect(ldr).toBe(compileToLDraw(model, catalogue));
    expect(ldr.match(/^0 STEP$/gm)).toHaveLength(entry.steps);
    expect(entry.partsList.reduce((sum, p) => sum + p.count, 0)).toBe(entry.pieces);
    expect(fs.readFileSync(path.join(library, entry.csv), "utf8")).toBe(partsCSV(entry.partsList, catalogue));
    const image = fs.readFileSync(path.join(library, entry.image));
    expect(image.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect([image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual([512, 512]);
  });
});
