import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { calibrateHome } from "../../models/gen/home-calibration";
import { homePiles, readHomeInventory } from "../../models/gen/home-piles";
import type { Placement } from "../types";

it("reads a counted reference once, preserves off-palette colours and excludes uncertain moulds", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "savebrick-home-"));
  try {
    const file = path.join(temp, "reviewed.json");
    fs.writeFileSync(file, JSON.stringify({ inventory: [
      { part: "3020", colour: 191, count: 2 }, { part: "3020", colour: 191, count: 4 },
      { part: "other", colour: 212, count: 12 }, { part: "3001", colour: 15, count: 3, unsure: true },
    ] }));
    const reference = readHomeInventory(file)!;
    expect(reference.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(reference.inventory).toEqual([{ part: "3020", colour: 191, count: 6 }]);
    expect(reference.excludedNonTarget).toBe(12);
    expect(reference.excludedUnsure).toBe(3);
    fs.writeFileSync(file, JSON.stringify({detections: []}));
    expect(() => readHomeInventory(file)).toThrow();
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});

it("bootstraps observed colour/mould pairs at all three measured sizes", () => {
  const rows = [{ part: "3020", colour: 191, count: 3 }, { part: "3001", colour: 212, count: 1 }];
  const samples = homePiles(42, rows);
  expect(samples).toHaveLength(300);
  expect(samples).toEqual(homePiles(42, rows));
  let plates = 0, total = 0;
  for (const { n, inventories } of samples) {
    expect(inventories[1].reduce((sum,i) => sum + i.count,0)).toBe(n);
    for (const i of inventories[1]) {
      expect(rows.some(r => i.part === r.part && i.colour === r.colour)).toBe(true);
      total += i.count;
      if (i.part === "3020") plates += i.count;
    }
  }
  expect(plates / total).toBeCloseTo(0.75, 1);
  expect(() => homePiles(42, [])).toThrow();
});

it("counts an off-palette piece once against fixed gaps of its mould and can use it for a flexible wall", () => {
  const home = { source: "unit test", sha256: "", inventory: [{ part: "3020", colour: 191, count: 1 }],
    excludedNonTarget: 0, excludedUnsure: 0 };
  const p: Placement = { part: "3020", colour: 4, x: 0, z: 0, layer: 0, rot: 0 };
  const make = (id: string, fixed: boolean, count: number) => ({
    id, name: id, steps: [Array.from({length:count}, () => p)],
    colourPolicy: { placementRegions: [Array.from({length:count}, () => "body")], regions: { body: { colourImportant: fixed } } },
  });
  const report = calibrateHome(home, [make("motif", true, 2), make("wall", false, 1)]);
  expect(report.buildable).toEqual(["wall"]);
  expect(report.missingOneOrTwo).toEqual(["motif"]);
  expect(report.withinTwo).toEqual(["wall", "motif"]);
  expect(report.offPalettePieces).toBe(1);
  expect(report.acrossDrawingFixedGapsWithOffPaletteStock).toBe(1);
  expect(report.frequentMissingNear).toEqual([{ part: "3020", drawings: 1, missingPieces: 2 }]);
  expect(report.frequentShapeShortagesNear).toEqual([{ part: "3020", drawings: 1, missingPieces: 1 }]);
});
