// A household reference is one reviewed, counted pile (IMG_7618); never pool its six views.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { InventoryItem } from "../../core/types";
import { root } from "../src/lib";
import { generator, randomPiles, thin, type ScenarioPile } from "./pile-scenarios";
import { mvpParts } from "./recognition";

const defaultSource = path.join(root, "data/real-home/inventory-IMG_7618.json");

export interface HomeInventory {
  source: string;
  sha256: string;
  inventory: InventoryItem[];
  excludedNonTarget: number;
  excludedUnsure: number;
}

/** Accept a reviewed table of {part, colour, count}, or an object with that table under inventory.
 * An explicitly requested missing/invalid file is an error. A missing default is a pending handoff. */
export function readHomeInventory(sourcePath?: string): HomeInventory | undefined {
  const file = sourcePath === undefined ? defaultSource : path.resolve(sourcePath);
  if (sourcePath === undefined && !fs.existsSync(file)) return undefined;
  const bytes = fs.readFileSync(file);
  const data = JSON.parse(bytes.toString("utf8"));
  const rows: unknown = Array.isArray(data) ? data : data?.inventory;
  if (!Array.isArray(rows)) throw new Error("需要按类别、颜色、数量汇总的 IMG_7618 清单：" + file);

  const inventory = new Map<string, InventoryItem>();
  let excludedNonTarget = 0, excludedUnsure = 0;
  for (const [index, row] of rows.entries()) {
    const error = () => new Error(`清单第 ${index + 1} 行需要零件编号、LDraw 色号和正整数数量`);
    if (!row || !Number.isSafeInteger(row.count) || row.count <= 0) throw error();
    if (row.unsure === true || row.part === "unsure") { excludedUnsure += row.count; continue; }
    if (typeof row.part !== "string" || !row.part.trim()) throw error();
    if (!mvpParts.has(row.part)) { excludedNonTarget += row.count; continue; }
    if (!Number.isSafeInteger(row.colour) || row.colour < 0) throw error();
    const key = row.part + "/" + row.colour;
    const line = inventory.get(key) ?? { part: row.part, colour: row.colour, count: 0 };
    line.count += row.count;
    inventory.set(key, line);
  }
  return {
    source: path.relative(root, file), sha256: createHash("sha256").update(bytes).digest("hex"),
    inventory: [...inventory.values()].sort((a, b) => a.part.localeCompare(b.part) || a.colour - b.colour),
    excludedNonTarget, excludedUnsure,
  };
}

/** Bootstrap the observed mould/colour pairs by physical count. This preserves their joint
 * distribution in expectation and allows comparison at the same three pre-recognition sizes. */
export function homePiles(initial: number, inventory: InventoryItem[]): ScenarioPile[] {
  const total = inventory.reduce((n, row) => n + row.count, 0);
  if (!total) throw new Error("清单中没有已确认的 23 类零件，无法生成家庭校准分布");
  const draw = generator(initial ^ 0x34da2b19), retention = generator(initial ^ 0x51f15e37);
  return randomPiles(initial).map(({ n }) => {
    const counts = new Map<number, number>();
    for (let i = 0; i < n; i++) {
      let ticket = Math.floor(draw() * total), index = 0;
      while (ticket >= inventory[index].count) ticket -= inventory[index++].count;
      counts.set(index, (counts.get(index) ?? 0) + 1);
    }
    const sampled = [...counts].map(([i, count]) => ({ ...inventory[i], count }));
    return { n, sourceIds: ["IMG_7618"], inventories: thin(sampled, retention) };
  });
}
