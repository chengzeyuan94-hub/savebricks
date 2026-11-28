import { readFileSync } from "node:fs";
import { generateMosaic, type PixelPattern } from "../../../core/generators/mosaic";
import type { Catalogue } from "../../../core/types";

const text = readFileSync(new URL("./pixels.txt", import.meta.url), "utf8")
  .split(/\r?\n/).filter(line => !line.startsWith("#")).join("\n").trim();
export const patterns: PixelPattern[] = text.split(/\n\s*\n/).map(block => {
  const [heading, ...rows] = block.split("\n");
  const [id, name, colours, publishedId] = heading.split("|").map(field => field.trim());
  const palette = Object.fromEntries(colours.split(/\s+/).map(entry => {
    const [symbol, number] = entry.split("=");
    return [symbol, Number(number)];
  }));
  return { id, name, palette, rows, publishedId };
});

export function mosaicCandidates(catalogue: Catalogue) {
  return patterns.flatMap(pattern =>
    (["panels", "strips"] as const).map(layout => generateMosaic(pattern, layout, catalogue)));
}
