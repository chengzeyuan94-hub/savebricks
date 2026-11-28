// Paired synthetic samples, stratified by physical pile size before recognition.
import fs from "node:fs";
import path from "node:path";
import type { InventoryItem, Model } from "../../core/types";
import { catalogue, root } from "../src/lib";
import { mvpParts } from "./recognition";

export const seed = 20261128;
export const buckets = [[15, 25], [26, 45], [46, 80]] as const;
export const retention = [1, 0.7, 0.5] as const;
export type Keep = typeof retention[number];
type SyntheticDistribution = "independent" | "sets";
export type Distribution = SyntheticDistribution | "home";

export interface ScenarioPile {
  n: number;
  sourceIds: string[];
  inventories: Record<Keep, InventoryItem[]>;
}

export function generator(initial: number) {
  let state = initial >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function weighted<T>(items: T[], weight: (item: T) => number, rand: () => number): T {
  let value = rand() * items.reduce((total, item) => total + weight(item), 0);
  for (const item of items) {
    value -= weight(item);
    if (value < 0) return item;
  }
  return items[items.length - 1];
}

type Piece = Pick<InventoryItem, "part" | "colour">;
function add(line: Piece, counts: Map<string, InventoryItem>) {
  const key = line.part + "/" + line.colour;
  const item = counts.get(key) ?? { part: line.part, colour: line.colour, count: 0 };
  item.count++;
  counts.set(key, item);
}

/** Keep the V4 PRNG sequence, draw order, shape weights, colour weights and bucket sizes. */
export function randomPiles(initial = seed) {
  const rand = generator(initial);
  const colours = catalogue.colourList.map(c => ({ code: c.code,
    weight: [0, 1, 2, 4, 14, 15, 71].includes(c.code) ? 5 : 1 }));
  const parts = catalogue.partList.filter(p => mvpParts.has(p.id));
  const plates = parts.filter(p => p.h === 1), bricks = parts.filter(p => p.h === 3);
  return buckets.flatMap(([lo, hi]) => Array.from({ length: 100 }, () => {
    const n = lo + Math.floor(rand() * (hi - lo + 1));
    const counts = new Map<string, InventoryItem>();
    let nPlates = 0;
    for (let i = 0; i < n; i++) {
      const isPlate = rand() < 2 / 3;
      if (isPlate) nPlates++;
      const part = weighted(isPlate ? plates : bricks, p => 1 / Math.sqrt(p.rank ?? 100), rand).id;
      const colour = weighted(colours, c => c.weight, rand).code;
      add({ part, colour }, counts);
    }
    return { n, nPlates, inventory: [...counts.values()] };
  }));
}

interface Source { id: string; pieces: Piece[] }
function readSourceBoms(): Source[] {
  const dir = path.join(root, "models/fixed");
  const archive: { prototypeIds: string[] } = JSON.parse(fs.readFileSync(
    path.join(root, "evidence/gen/v6/v4-model-demands.json"), "utf8"));
  return archive.prototypeIds.map(id => {
    const model: Model = JSON.parse(fs.readFileSync(path.join(dir, id + ".json"), "utf8"));
    const pieces = model.steps.flat().filter(p => mvpParts.has(p.part)).map(p => {
      if (p.colour === "any") throw new Error("Source BOM needs a measured colour: " + model.id);
      return { part: p.part, colour: p.colour };
    });
    return { id: model.id, pieces };
  }).filter(s => s.pieces.length > 0);
}

/** Mix actual pieces from distinct prototype BOMs without replacement. Only combinations
 * large enough to form this pile are eligible. Larger real piles therefore favour larger BOMs. */
function remnants(sources: Source[], size: number, rand: () => number) {
  const biggest = [...sources].sort((a, b) => b.pieces.length - a.pieces.length);
  const feasible = [2, 3, 4].filter(k => biggest.slice(0, k).reduce((n, s) => n + s.pieces.length, 0) >= size);
  if (!feasible.length) throw new Error("Not enough prototype pieces for a pile of " + size);
  const count = feasible[Math.floor(rand() * feasible.length)];
  const selected: Source[] = [];
  let pool = biggest;
  let units = 0;
  for (let i = 0; i < count; i++) {
    const remaining = count - i - 1;
    const eligible = pool.filter(source => {
      const reserve = pool.filter(s => s !== source).slice(0, remaining);
      return units + source.pieces.length + reserve.reduce((n, s) => n + s.pieces.length, 0) >= size;
    });
    const chosen = eligible[Math.floor(rand() * eligible.length)];
    selected.push(chosen);
    units += chosen.pieces.length;
    pool = pool.filter(s => s !== chosen);
  }

  const counts = new Map<string, InventoryItem>();
  const bag: Piece[] = [];
  for (const source of selected) {
    // Every chosen source contributes, including when a small remnant comes from a tiny BOM.
    const index = Math.floor(rand() * source.pieces.length);
    add(source.pieces[index], counts);
    bag.push(...source.pieces.slice(0, index), ...source.pieces.slice(index + 1));
  }
  for (let n = count; n < size; n++) {
    const index = Math.floor(rand() * bag.length);
    add(bag[index], counts);
    bag[index] = bag[bag.length - 1];
    bag.pop();
  }
  return { sourceIds: selected.map(s => s.id), inventory: [...counts.values()] };
}

/** One independent uniform variate per physical piece; reuse its value for every keep scenario. */
export function thin(inventory: InventoryItem[], rand: () => number): ScenarioPile["inventories"] {
  const kept: ScenarioPile["inventories"] = { 1: inventory, 0.7: [], 0.5: [] };
  for (const row of inventory) {
    let medium = 0, low = 0;
    for (let i = 0; i < row.count; i++) {
      const u = rand();
      if (u < 0.7) medium++;
      if (u < 0.5) low++;
    }
    if (medium) kept[0.7].push({ ...row, count: medium });
    if (low) kept[0.5].push({ ...row, count: low });
  }
  return kept;
}

export function scenarioPiles(distribution: SyntheticDistribution, initial = seed): ScenarioPile[] {
  const residualRand = generator(initial ^ 0x85ebca6b);
  const keepRand = generator(initial ^ 0x51f15e37);
  const sources = distribution === "sets" ? readSourceBoms() : [];
  return randomPiles(initial).map(pile => {
    const sample = distribution === "sets" ? remnants(sources, pile.n, residualRand)
      : { sourceIds: [], inventory: pile.inventory };
    return { n: pile.n, sourceIds: sample.sourceIds, inventories: thin(sample.inventory, keepRand) };
  });
}
