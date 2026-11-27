import type { CatalogColour, CatalogPart, Catalogue } from "./types";
import { makeCatalogue } from "@core/types";

export interface Catalog {
  parts: CatalogPart[];
  colours: CatalogColour[];
  partById: Map<string, CatalogPart>;
  colourByCode: Map<number, CatalogColour>;
  /** indexed catalogue for core functions */
  core: Catalogue;
}

const BASE = import.meta.env.BASE_URL;

let loading: Promise<Catalog> | null = null;
let loaded: Catalog | null = null;

export function loadCatalog(): Promise<Catalog> {
  if (!loading) {
    loading = (async () => {
      const [p, c] = await Promise.all([
        fetch(`${BASE}catalog/parts.json`).then(okJson),
        fetch(`${BASE}catalog/colours.json`).then(okJson),
      ]);
      const parts: CatalogPart[] = p.parts;
      const colours: CatalogColour[] = c.colours;
      loaded = {
        parts,
        colours,
        partById: new Map(parts.map((x) => [x.id, x])),
        colourByCode: new Map(colours.map((x) => [x.code, x])),
        core: makeCatalogue(parts, colours),
      };
      return loaded;
    })();
    loading.catch(() => (loading = null));
  }
  return loading;
}

export function catalog(): Catalog {
  if (!loaded) throw new Error("catalog not loaded");
  return loaded;
}

async function okJson(r: Response) {
  if (!r.ok) throw new Error(`${r.url}: HTTP ${r.status}`);
  return r.json();
}

export const KIND_ZH: Record<string, string> = {
  brick: "砖",
  plate: "薄板",
  tile: "光面板",
  slope: "斜坡",
  "slope-inverted": "反斜坡",
  round: "圆形",
  curved: "弧形",
  cone: "圆锥",
};

export function partName(id: string): string {
  if (id === "other") return "其他零件";
  return loaded?.partById.get(id)?.name_zh ?? "零件";
}

export function colourName(code: number): string {
  const c = loaded?.colourByCode.get(code);
  if (!c) return "";
  return c.name_zh.endsWith("色") ? c.name_zh : c.name_zh + "色";
}

export function colourHex(code: number): string {
  return loaded?.colourByCode.get(code)?.rgb ?? "#A0A5A9";
}

export function edgeHex(code: number): string {
  return loaded?.colourByCode.get(code)?.edge ?? "#333333";
}

/** "1 块 红色 2×4 砖" */
export function describe(part: string, colour: number, count?: number): string {
  const s = `${colourName(colour)} ${partName(part)}`.trim();
  return count === undefined ? s : `${count} 块 ${s}`;
}
