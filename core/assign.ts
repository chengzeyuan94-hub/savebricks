// Colour assignment of inventory bricks to placements (shared by matcher and tiler).
import type { ColourSpec, InventoryItem } from "./types";

/** Inventory stock: part → colour → count. */
export type Stock = Map<string, Map<number, number>>;

export function makeStock(inventory: InventoryItem[], knownPart?: (id: string) => boolean): Stock {
  const s: Stock = new Map();
  for (const it of inventory) {
    if (!(it.count > 0) || (knownPart && !knownPart(it.part))) continue;
    let m = s.get(it.part);
    if (!m) s.set(it.part, (m = new Map()));
    m.set(it.colour, (m.get(it.colour) ?? 0) + Math.floor(it.count));
  }
  return s;
}

export function stockTotal(s: Stock): number {
  let n = 0;
  for (const m of s.values()) for (const c of m.values()) n += c;
  return n;
}

export function partTotal(s: Stock, part: string): number {
  let n = 0;
  for (const c of s.get(part)?.values() ?? []) n += c;
  return n;
}

export interface AssignInput {
  part: string;
  colour: ColourSpec;
  region?: string;
}

/**
 * Tracks consumption against a stock without copying it.
 * remaining(part, colour) = stock − used − (optionally) reserved-for-later demand.
 */
class Ledger {
  used = new Map<string, Map<number, number>>();
  constructor(readonly stock: Stock) {}
  remaining(part: string, colour: number): number {
    const have = this.stock.get(part)?.get(colour) ?? 0;
    return have - (this.used.get(part)?.get(colour) ?? 0);
  }
  take(part: string, colour: number, n: number): void {
    let m = this.used.get(part);
    if (!m) this.used.set(part, (m = new Map()));
    m.set(colour, (m.get(colour) ?? 0) + n);
  }
  colours(part: string): number[] {
    return [...(this.stock.get(part)?.keys() ?? [])];
  }
}

/** Group key: region, else the designer colour (all no-region placements of one colour form a group). */
export function groupKey(p: AssignInput): string {
  if (p.region !== undefined && p.region !== "") return `r:${p.region}`;
  return p.colour === "any" ? "any" : `c:${p.colour}`;
}

/**
 * Assign one inventory brick (same mould) to every placement.
 * Returns the colour per placement, or null when no brick of that mould is left.
 * Groups (regions) are processed in descending size; within a group:
 *  1. every placement gets its designer colour if enough bricks remain (exact);
 *  2. else one substitute colour that covers the whole group, preferring colours not needed
 *     by later groups' designer colours, then the most remaining units;
 *  3. else split: per mould, designer colour first, then colours by most remaining units.
 */
export function assignColours(items: AssignInput[], stock: Stock): (number | null)[] {
  const ledger = new Ledger(stock);
  const out: (number | null)[] = new Array(items.length).fill(null);
  const groups = new Map<string, number[]>();
  items.forEach((p, i) => {
    const k = groupKey(p);
    const g = groups.get(k);
    if (g) g.push(i);
    else groups.set(k, [i]);
  });
  const order = [...groups.entries()].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1));

  // Designer-colour demand of groups not yet processed (to avoid stealing it with substitutes).
  const reserved = new Map<string, number>();
  const rk = (part: string, c: number) => `${part}|${c}`;
  for (const [, idx] of order) for (const i of idx) {
    const c = items[i].colour;
    if (c !== "any") reserved.set(rk(items[i].part, c), (reserved.get(rk(items[i].part, c)) ?? 0) + 1);
  }
  const free = (part: string, c: number) => ledger.remaining(part, c) - (reserved.get(rk(part, c)) ?? 0);

  for (const [, idx] of order) {
    // release this group's own reservation
    for (const i of idx) {
      const c = items[i].colour;
      if (c !== "any") reserved.set(rk(items[i].part, c), (reserved.get(rk(items[i].part, c)) ?? 0) - 1);
    }
    const needPart = new Map<string, number>();
    const needExact = new Map<string, number>();
    let hasAny = false;
    for (const i of idx) {
      const p = items[i];
      needPart.set(p.part, (needPart.get(p.part) ?? 0) + 1);
      if (p.colour === "any") hasAny = true;
      else needExact.set(rk(p.part, p.colour), (needExact.get(rk(p.part, p.colour)) ?? 0) + 1);
    }
    // 1. exact
    if (!hasAny) {
      let ok = true;
      for (const [k, n] of needExact) {
        const [part, c] = splitKey(k);
        if (ledger.remaining(part, c) < n) {
          ok = false;
          break;
        }
      }
      if (ok) {
        for (const i of idx) {
          const c = items[i].colour as number;
          ledger.take(items[i].part, c, 1);
          out[i] = c;
        }
        continue;
      }
    }
    // 2. one colour for the whole group
    const parts = [...needPart.keys()];
    const cands = new Set<number>(ledger.colours(parts[0]));
    let best: number | null = null;
    let bestKey: [number, number, number] | null = null;
    for (const c of cands) {
      let covers = true;
      let freeCovers = true;
      let units = 0;
      for (const part of parts) {
        const n = needPart.get(part)!;
        const r = ledger.remaining(part, c);
        if (r < n) {
          covers = false;
          break;
        }
        if (free(part, c) < n) freeCovers = false;
        units += r;
      }
      if (!covers) continue;
      const key: [number, number, number] = [freeCovers ? 1 : 0, units, -c];
      if (!bestKey || cmp3(key, bestKey) > 0) {
        best = c;
        bestKey = key;
      }
    }
    if (best !== null) {
      for (const i of idx) {
        ledger.take(items[i].part, best, 1);
        out[i] = best;
      }
      continue;
    }
    // 3. split per mould
    for (const part of parts) {
      const list = idx.filter((i) => items[i].part === part);
      const rest: number[] = [];
      for (const i of list) {
        const c = items[i].colour;
        if (c !== "any" && ledger.remaining(part, c) > 0) {
          ledger.take(part, c, 1);
          out[i] = c;
        } else rest.push(i);
      }
      while (rest.length) {
        let bc: number | null = null;
        let bk: [number, number, number] | null = null;
        for (const c of ledger.colours(part)) {
          const r = ledger.remaining(part, c);
          if (r <= 0) continue;
          const k: [number, number, number] = [Math.max(0, free(part, c)), r, -c];
          if (!bk || cmp3(k, bk) > 0) {
            bc = c;
            bk = k;
          }
        }
        if (bc === null) break;
        const n = Math.min(rest.length, ledger.remaining(part, bc));
        for (const i of rest.splice(0, n)) {
          ledger.take(part, bc, 1);
          out[i] = bc;
        }
      }
    }
  }
  return out;
}

function splitKey(k: string): [string, number] {
  const at = k.lastIndexOf("|");
  return [k.slice(0, at), Number(k.slice(at + 1))];
}

function cmp3(a: [number, number, number], b: [number, number, number]): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}
