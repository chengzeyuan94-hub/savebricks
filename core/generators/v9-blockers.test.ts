import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { swatchCredits, v9Blockers } from "../../models/gen/v9-blockers";
import { makeStock } from "../assign";
import { compileWebDemand, matchWeb } from "../web-match";
import { recognitionFor } from "../../models/gen/recognition";
import { scenarioPiles } from "../../models/gen/pile-scenarios";
import { v8Evidence, v8Library } from "../../models/gen/pile-report";

describe("V9 paired attribution", () => {
  it("shares only the extra shape-adjusted deficit across interchangeable swatches", () => {
    const deficits = [{ part: "3023", colour: 0, count: 3 }, { part: "3023", colour: 15, count: 1 }];
    expect(swatchCredits(deficits, 2)).toEqual([
      { part: "3023", colour: 0, pieces: 1.5 }, { part: "3023", colour: 15, pieces: 0.5 },
    ]);
    expect(swatchCredits(deficits, 0)).toEqual([]);
    expect(() => swatchCredits(deficits, 5)).toThrow();
  });

  const report = v9Blockers();

  it("partitions every lost pile once at both thresholds and reproduces V8 endpoints", () => {
    const archive = JSON.parse(fs.readFileSync(path.join(v8Evidence, "simulation.json"), "utf8")) as {
      rows: { distribution: string; keep: number; colour: string; range: number[];
        excludingUpTo8: { exact: number; withinTwo: number } }[];
    };
    for (const row of report.strata) {
      const field = row.limit === 0 ? "exact" : "withinTwo";
      const old = archive.rows.filter(r => r.distribution === "independent" && r.range[0] === 15 && r.keep === row.keep);
      expect(row.shapePass).toBe(old.find(r => r.colour === "shape")!.excludingUpTo8[field]);
      expect(row.groupedPass).toBe(old.find(r => r.colour === "prd5")!.excludingUpTo8[field]);
      expect(row.shapePass - row.webPass).toBe(row.lostToFixedColour);
      expect(row.webPass - row.groupedPass).toBe(row.lostToRegionColour);
      expect(row.lost.length).toBe(row.shapePass - row.groupedPass);
      expect(new Set(row.lost.map(c => c.pile)).size).toBe(row.lost.length);
    }
  });

  it("reproduces every single-region counterfactual by actually relaxing that region", () => {
    const models = v8Library().models.filter(m => recognitionFor(m.steps) === "mvp23" && m.steps.flat().length > 8)
      .map(m => {
        const policy = m.colourPolicy!;
        const variants = Object.entries(policy.regions).filter(([, r]) => r.colourImportant).map(([region]) => ({
          region, demand: compileWebDemand(m, { ...policy,
            regions: { ...policy.regions, [region]: { colourImportant: false } } }),
        }));
        return { id: m.id, demand: compileWebDemand(m, policy), variants };
      });
    const expected = new Map<string, number[]>();
    for (const pile of scenarioPiles("independent").filter(p => p.n <= 25)) for (const keep of [1, 0.7] as const) {
      const stock = makeStock(pile.inventories[keep]);
      const matches = models.map(m => ({ m, web: matchWeb(m.demand, stock) }));
      const pileAlreadyPasses = matches.some(({ web }) => web.missingCount <= 2);
      for (const { m, web } of matches) {
        if (web.shapeMissingCount > 2) continue;
        for (const { region, demand } of m.variants) {
          const newGap = matchWeb(demand, stock).missingCount;
          if (newGap >= web.missingCount) continue;
          const key = m.id + "/" + region;
          const row = expected.get(key) ?? [0, 0, 0, 0];
          row[0]++;
          row[1] += web.missingCount - newGap;
          if (web.missingCount > 2 && newGap <= 2) {
            row[2]++;
            if (!pileAlreadyPasses) row[3]++;
          }
          expected.set(key, row);
        }
      }
    }
    expect(new Map(report.regionCounterfactuals.map(r => [r.model + "/" + r.region,
      [r.evaluations, r.missingPiecesAvoided, r.rescuedModelCases, r.rescuedPileCases]]))).toEqual(expected);
  });
});
