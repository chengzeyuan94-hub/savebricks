import { partTotal, type Stock } from "./assign";
import type { ColourPolicy } from "./colour-policy";
import { compilePrd5 } from "./prd5-match";
import type { MissingItem, Model } from "./types";

export interface WebMouldDemand {
  part: string;
  total: number;
  fixed: MissingItem[];
}

export type WebDemand = WebMouldDemand[];

/** The website and the grouped preview use the same published fixed-colour reservations. */
export function compileWebDemand(model: Pick<Model, "steps">, policy: ColourPolicy): WebDemand {
  const { fixed } = compilePrd5(model, policy);
  const byPart = new Map<string, WebMouldDemand>();
  for (const step of model.steps) for (const { part } of step) {
    const demand = byPart.get(part);
    if (demand) demand.total++;
    else byPart.set(part, { part, total: 1, fixed: [] });
  }
  for (const row of fixed) byPart.get(row.part)!.fixed.push(row);
  return [...byPart.values()];
}

/** Minimum additional pieces needed for a green plan, allowing mixed colours in flexible regions. */
export function matchWeb(demand: WebDemand, stock: Stock) {
  let missingCount = 0, shapeMissingCount = 0;
  const parts = demand.map(({ part, total, fixed }) => {
    const shapeMissing = Math.max(0, total - partTotal(stock, part));
    const available = stock.get(part);
    const fixedMissing: MissingItem[] = [];
    let fixedCount = 0;
    for (const line of fixed) {
      const short = line.count - (available?.get(line.colour) ?? 0);
      if (short > 0) {
        fixedMissing.push({ part, colour: line.colour, count: short });
        fixedCount += short;
      }
    }
    // Adding a required swatch also supplies one unit of its mould.
    const missing = Math.max(shapeMissing, fixedCount);
    missingCount += missing;
    shapeMissingCount += shapeMissing;
    return { part, shapeMissing, fixedMissing, missing };
  });
  return { missingCount, shapeMissingCount, parts };
}
