import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { root } from "../../models/src/lib";
import { currentLibrary, v8Evidence } from "../../models/gen/pile-report";
import { scenarioPiles } from "../../models/gen/pile-scenarios";
import { recognitionFor } from "../../models/gen/recognition";
import { webSensitivity } from "../../models/gen/web-sensitivity";
import { makeStock } from "../assign";
import { compileWebDemand, matchWeb } from "../web-match";

it("追加新款保留原 180 个 ID、顺序、摆位和 LDraw 文件", () => {
  const original = JSON.parse(fs.readFileSync(path.join(root, "evidence/gen/v9/library-before.json"), "utf8"));
  const dir = path.join(root, "web/public/library");
  type Drawing = { id: string; ldr: string; placements: Record<string, unknown>[][] };
  const index: { models: Drawing[] } = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
  const first = index.models.slice(0, original.ids.length);
  expect(first.map(m => m.id)).toEqual(original.ids);
  const hash = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
  const placements = first.map(m => {
    const keys = [...new Set(m.placements.flat().flatMap(p => Object.keys(p)))].sort();
    return hash(JSON.stringify(m.placements, keys));
  });
  expect(hash(placements.join(""))).toBe(original.placementsSha256);
  expect(hash(first.map(m => hash(fs.readFileSync(path.join(dir, m.ldr)))).join(""))).toBe(original.ldrawSha256);
});

it("同堆重现旧 54 格，网页增款前后均按原实物件数分档", () => {
  const result = webSensitivity();
  const old = JSON.parse(fs.readFileSync(path.join(v8Evidence, "simulation.json"), "utf8"));
  expect(result.rows.slice(0, 54)).toEqual(old.rows);
  expect(result.inventoryProfiles).toEqual(old.inventoryProfiles);
  expect(result.reviewCrosscheck).toEqual(old.reviewCrosscheck);
  expect(result.legacyLibraryCount).toBe(180);
  const web = result.rows.slice(54);
  expect(web).toHaveLength(18);
  expect(result.webBefore).toHaveLength(18);
  for (const [i, row] of web.entries()) {
    const before = result.webBefore[i];
    const shape = result.rows[i * 3];
    const grouped = result.rows[i * 3 + 2];
    expect(row.colour).toBe("web");
    expect(row.samples).toBe(100);
    for (const r of [before, row]) {
      expect([r.distribution, r.range, r.keep, r.physicalPieces, r.recognizedPieces])
        .toEqual([shape.distribution, shape.range, shape.keep, shape.physicalPieces, shape.recognizedPieces]);
    }
    for (const metric of ["exact", "withinTwo"] as const) {
      for (const [s, w, g, after] of [[shape, before, grouped, row],
        [shape.excludingUpTo8, before.excludingUpTo8, grouped.excludingUpTo8, row.excludingUpTo8]]) {
        expect(w[metric]).toBeGreaterThanOrEqual(g[metric]);
        expect(w[metric]).toBeLessThanOrEqual(s[metric]);
        expect(after[metric]).toBeGreaterThanOrEqual(w[metric]);
      }
    }
  }
  const small = result.webBefore.filter(r => r.distribution === "independent" && r.range[0] === 15);
  expect(small.map(r => [r.excludingUpTo8.exact, r.excludingUpTo8.withinTwo]))
    .toEqual([[8, 77], [1, 37], [0, 10]]);
}, 60000);

it.each([20261128, 20261201])("独立小堆排除超小款后仍达到 60/40 的网页门槛（种子 %i）", initial => {
  const needs = currentLibrary().models.filter(m => m.steps.flat().length > 8 && recognitionFor(m.steps) === "mvp23")
    .map(m => compileWebDemand(m, m.colourPolicy!));
  const piles = scenarioPiles("independent", initial).filter(p => p.n >= 15 && p.n <= 25);
  expect(piles).toHaveLength(100);
  for (const [keep, minimum] of [[1, 60], [0.7, 40]] as const) {
    const hits = piles.filter(pile => {
      const stock = makeStock(pile.inventories[keep]);
      return needs.some(demand => matchWeb(demand, stock).missingCount <= 2);
    });
    expect(hits.length).toBeGreaterThanOrEqual(minimum);
  }
});
