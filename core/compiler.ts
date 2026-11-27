// Model source → LDraw MPD text (docs/SPEC.md "Model source format").
import { ldrawTransform } from "./geometry";
import { DEFAULT_COLOUR, type Catalogue, type ColourAssignment, type Model } from "./types";

/** Format a number for LDraw output: at most 4 decimals, no trailing zeros, no "-0". */
export function fmt(n: number): string {
  let r = Math.round(n * 10000) / 10000;
  if (Object.is(r, -0) || r === 0) r = 0;
  let s = r.toFixed(4);
  if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
  return s === "-0" ? "0" : s;
}

/**
 * Compile a model to LDraw MPD text. `colourAssignment` (same shape as model.steps) overrides
 * placement colours; otherwise designer colours are used and "any" becomes 71.
 * Throws on unknown parts (run the checker first).
 */
export function compileToLDraw(model: Model, catalogue: Catalogue, colourAssignment?: ColourAssignment): string {
  const lines: string[] = [];
  lines.push(`0 FILE ${model.id}.ldr`);
  lines.push(`0 ${model.name}`);
  lines.push(`0 Name: ${model.id}.ldr`);
  lines.push(`0 Author: 拼啥 model library`);
  model.steps.forEach((step, si) => {
    step.forEach((p, pi) => {
      const part = catalogue.parts.get(p.part);
      if (!part) throw new Error(`unknown part ${p.part} at step ${si + 1}`);
      const assigned = colourAssignment?.[si]?.[pi];
      const colour = assigned ?? (p.colour === "any" ? DEFAULT_COLOUR : p.colour);
      const { pos, matrix } = ldrawTransform(part, p);
      lines.push(["1", String(colour), ...pos.map(fmt), ...matrix.map(fmt), part.ldraw].join(" "));
    });
    lines.push("0 STEP");
  });
  return lines.join("\n") + "\n";
}
