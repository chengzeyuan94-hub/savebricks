// Test helper (Node only): the fixture catalogue, plus the real catalogue when it exists.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeCatalogue, type Catalogue, type PartDef, type Placement, type Rot } from "../types";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");

export function fixtureCatalogue(): Catalogue {
  const j = JSON.parse(fs.readFileSync(path.join(here, "catalog.json"), "utf8"));
  return makeCatalogue(j.parts, j.colours);
}

export function realCatalogue(): Catalogue | null {
  const p = path.join(root, "catalog/parts.json");
  const c = path.join(root, "catalog/colours.json");
  if (!fs.existsSync(p) || !fs.existsSync(c)) return null;
  return makeCatalogue(JSON.parse(fs.readFileSync(p, "utf8")), JSON.parse(fs.readFileSync(c, "utf8")));
}

/** [name, catalogue] pairs: always the fixture, plus the real catalogue when present. */
export function catalogues(): Array<[string, Catalogue]> {
  const out: Array<[string, Catalogue]> = [["fixture", fixtureCatalogue()]];
  const r = realCatalogue();
  if (r) out.push(["real", r]);
  return out;
}

export const repoRoot = root;

/**
 * Placement helper independent of the catalogue's w/d convention: `long` = "x" puts the part's
 * longer side along world X, "z" along world Z.
 */
export function put(
  cat: Catalogue,
  part: string,
  x: number,
  z: number,
  layer: number,
  long: "x" | "z" = "x",
  colour: Placement["colour"] = 4,
  extra: Partial<Placement> = {},
): Placement {
  const p: PartDef | undefined = cat.parts.get(part);
  let rot: Rot = 0;
  if (p && p.w !== p.d) {
    const wLonger = p.w > p.d;
    rot = (long === "x") === wLonger ? 0 : 90;
  }
  return { part, colour, x, z, layer, rot, ...extra };
}
