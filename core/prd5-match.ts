// A flexible region may keep its complete authored pattern or switch every piece to one
// common colour across all moulds. All quantities count physical pieces, not studs.
import type { Stock } from "./assign";
import type { ColourPolicy } from "./colour-policy";
import { DEFAULT_COLOUR, type MissingItem, type Model, type Placement } from "./types";

interface Region {
  key: string;
  preferred: number;
  total: number;
  parts: Map<string, number>;
  authored: Map<string, MissingItem>;
}
interface LocalGroup extends Omit<Region, "parts" | "authored"> {
  design: { part: number; colour: number; count: number }[];
  needs: { part: number; count: number }[];
}
interface Component {
  parts: string[];
  groups: LocalGroup[];
  firstSingleton: number;
  // Remaining demand by mould at each level, including the terminal singletons.
  suffix: number[][];
}
export interface Prd5Demand {
  fixed: MissingItem[];
  parts: string[];
  components: Component[];
}
export interface Prd5Result {
  missingCount: number;
  missing: MissingItem[];
  fixedMissing: MissingItem[];
  /** Flexible regions using their authored multi-colour recipe, with no substitutions. */
  retainedDesignGroups: string[];
  /** Actual colour code for each remaining flexible region, including off-catalogue colours. */
  groupColours: Record<string, number>;
}

/** UI preview: read the region key from policy.placementRegions[step][index]. Fixed
 * regions and retained authored palettes use the original placement colour. */
export function prd5PlacementColour(placement: Pick<Placement, "colour">, regionKey: string,
                                    result: Pick<Prd5Result, "groupColours">): number {
  return result.groupColours[regionKey] ?? (placement.colour === "any" ? DEFAULT_COLOUR : placement.colour);
}

function addMissing(rows: Map<string, MissingItem>, part: string, colour: number, count: number) {
  if (!count) return;
  const key = part + "/" + colour;
  const row = rows.get(key);
  if (row) row.count += count;
  else rows.set(key, { part, colour, count });
}

function compileComponent(regions: Region[]): Component {
  const parts = [...new Set(regions.flatMap(r => [...r.parts.keys()]))];
  const groups = regions.map(({ parts: demand, authored, ...r }) => {
    const recipe = [...authored.values()];
    // A single design colour is already one of the uniform choices. An explicit "any"
    // has no authored colour to retain and is covered by the uniform replacement rule.
    const hasDesign = recipe.reduce((n, item) => n + item.count, 0) === r.total &&
      new Set(recipe.map(item => item.colour)).size > 1;
    return {
      ...r, needs: [...demand].map(([id, count]) => ({ part: parts.indexOf(id), count })),
      design: hasDesign ? recipe.map(p => ({ ...p, part: parts.indexOf(p.part) })) : [],
    };
  }).sort((a, b) => b.total - a.total || b.needs.length - a.needs.length || a.key.localeCompare(b.key, "en"));
  const i = groups.findIndex(g => g.total === 1);
  const firstSingleton = i === -1 ? groups.length : i;
  const suffix = new Array<number[]>(firstSingleton + 1);
  suffix[firstSingleton] = parts.map(() => 0);
  for (const g of groups.slice(firstSingleton)) suffix[firstSingleton][g.needs[0].part]++;
  for (let d = firstSingleton - 1; d >= 0; d--) {
    suffix[d] = [...suffix[d + 1]];
    for (const { part, count } of groups[d].needs) suffix[d][part] += count;
  }
  return { parts, groups, firstSingleton, suffix };
}

export function compilePrd5(model: Pick<Model, "steps">, policy: ColourPolicy): Prd5Demand {
  if (policy.placementRegions.length !== model.steps.length) throw new Error("颜色区域与图纸步骤不符");
  const fixed = new Map<string, MissingItem>();
  const regions = new Map<string, Region>();
  const parts = new Set<string>();
  for (const [si, step] of model.steps.entries()) {
    if (policy.placementRegions[si]?.length !== step.length) throw new Error("颜色区域与放置数量不符");
    for (const [pi, piece] of step.entries()) {
      parts.add(piece.part);
      const key = policy.placementRegions[si][pi];
      const rule = Object.hasOwn(policy.regions, key) && policy.regions[key];
      if (!rule) throw new Error("没有标注的颜色区域：" + key);
      if (rule.colourImportant) {
        if (piece.colour === "any") throw new Error("重要颜色未指定：" + key);
        addMissing(fixed, piece.part, piece.colour, 1);
      } else {
        const region = regions.get(key) ?? {
          key, preferred: DEFAULT_COLOUR, total: 0, parts: new Map<string, number>(), authored: new Map<string, MissingItem>(),
        };
        region.total++;
        region.parts.set(piece.part, (region.parts.get(piece.part) ?? 0) + 1);
        regions.set(key, region);
        if (piece.colour !== "any") addMissing(region.authored, piece.part, piece.colour, 1);
      }
    }
  }
  for (const region of regions.values()) {
    const votes = new Map<number, number>();
    for (const { colour, count } of region.authored.values()) votes.set(colour, (votes.get(colour) ?? 0) + count);
    if (votes.size) region.preferred = [...votes].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  }
  // Groups competing for no common mould can be optimised independently.
  const byPart = new Map<string, Region[]>();
  for (const g of regions.values()) for (const part of g.parts.keys()) {
    const related = byPart.get(part) ?? [];
    related.push(g);
    byPart.set(part, related);
  }
  const components: Component[] = [];
  const seen = new Set<Region>();
  for (const group of regions.values()) {
    if (seen.has(group)) continue;
    const connected = [group];
    seen.add(group);
    for (let i = 0; i < connected.length; i++) for (const part of connected[i].parts.keys()) {
      for (const adjacent of byPart.get(part)!) if (!seen.has(adjacent)) {
        connected.push(adjacent);
        seen.add(adjacent);
      }
    }
    components.push(compileComponent(connected));
  }
  return { fixed: [...fixed.values()], parts: [...parts], components };
}

type GroupChoice = number | "design";

/** Exact branch-and-bound over whole-region alternatives. The bounds relax either
 * colour constraints or competition for shared pieces, so neither understates capacity. */
function chooseColours(component: Component, stock: Stock): GroupChoice[] {
  const { groups, parts, suffix, firstSingleton } = component;
  if (!firstSingleton) return [];
  const colours = [...new Set(parts.flatMap(id => [...(stock.get(id)?.keys() ?? [])]))].sort((a, b) => a - b);
  const colourIndex = new Map(colours.map((c, i) => [c, i]));
  const available = parts.map(id => colours.map(c => stock.get(id)?.get(c) ?? 0));
  const totals = available.map(row => row.reduce((a, b) => a + b, 0));
  const current: GroupChoice[] = [];
  let best = -1, winners: GroupChoice[] = [];
  const alternatives = groups.slice(0, firstSingleton).map(group => {
    const options: { choice: GroupChoice; needs: { part: number; c: number; count: number }[] }[] = [];
    if (group.design.length) {
      const needs = group.design.flatMap(({ part, colour, count }) => {
        const c = colourIndex.get(colour);
        return c === undefined ? [] : [{ part, c, count }];
      });
      options.push({ choice: "design", needs });
    }
    // Original palette wins ties before the preferred uniform colour and numerical order.
    for (const colour of [group.preferred, ...colours.filter(c => c !== group.preferred)]) {
      const c = colourIndex.get(colour);
      if (c !== undefined) options.push({ choice: colour, needs: group.needs.map(need => ({ ...need, c })) });
    }
    return options;
  });

  function gain(option: (typeof alternatives)[number][number]): number {
    let n = 0;
    for (const { part, c, count } of option.needs) n += Math.min(count, available[part][c]);
    return n;
  }
  function search(d: number, filled: number) {
    const freeByMould = suffix[d].reduce((sum, need, p) => sum + Math.min(need, totals[p]), 0);
    if (filled + freeByMould <= best) return;
    if (d === firstSingleton) {
      // A one-piece region can use any remaining colour of its mould.
      best = filled + freeByMould;
      winners = current.slice();
      return;
    }
    let freeByRegion = suffix[firstSingleton].reduce((sum, need, p) => sum + Math.min(need, totals[p]), 0);
    for (let i = d; i < firstSingleton; i++) {
      let max = 0;
      for (const option of alternatives[i]) max = Math.max(max, gain(option));
      freeByRegion += max;
    }
    const upper = filled + Math.min(freeByMould, freeByRegion);
    if (upper <= best) return;
    const choices = alternatives[d].map(option => ({ option, hits: gain(option) })).filter(o => o.hits > 0)
      .sort((a, b) => b.hits - a.hits);
    if (!choices.length) {
      current[d] = groups[d].design.length ? "design" : groups[d].preferred;
      search(d + 1, filled);
      return;
    }
    // A zero-yield choice cannot outperform all positive choices: each piece taken now
    // displaces at most one later hit. Different recipes that spend exactly the same
    // inventory also produce identical remaining subproblems.
    const seen = new Set<string>();
    for (const { option, hits } of choices) {
      const spent = option.needs.map(({ part, c, count }) => Math.min(count, available[part][c]));
      if (choices.length > 1 && groups[d].design.length) {
        const signature = option.needs.flatMap(({ part, c }, i) => spent[i] ? [part + "/" + c + "/" + spent[i]] : []).sort().join(",");
        if (seen.has(signature)) continue;
        seen.add(signature);
      }
      current[d] = option.choice;
      for (const [i, { part, c }] of option.needs.entries()) {
        available[part][c] -= spent[i]; totals[part] -= spent[i];
      }
      search(d + 1, filled + hits);
      for (const [i, { part, c }] of option.needs.entries()) {
        available[part][c] += spent[i]; totals[part] += spent[i];
      }
      if (best === upper) break;
    }
  }
  search(0, 0);
  return winners;
}

export function matchPrd5(demand: Prd5Demand, stock: Stock): Prd5Result {
  const remaining: Stock = new Map(demand.parts.map(id =>
    [id, new Map([...(stock.get(id) ?? [])].filter(([, count]) => count > 0))]));
  const missing = new Map<string, MissingItem>();
  const groupColours: Record<string, number> = Object.create(null);
  const retainedDesignGroups: string[] = [];
  function allocate(part: string, colour: number, count: number) {
    const row = remaining.get(part)!;
    const have = row.get(colour) ?? 0;
    const used = Math.min(have, count);
    if (have > used) row.set(colour, have - used);
    else row.delete(colour);
    addMissing(missing, part, colour, count - used);
  }
  for (const line of demand.fixed) allocate(line.part, line.colour, line.count);
  const fixedMissing = [...missing.values()].map(line => ({ ...line }));
  for (const component of demand.components) {
    const chosen = chooseColours(component, remaining);
    for (const [i, group] of component.groups.entries()) {
      let colour = chosen[i] ?? group.preferred;
      if (colour === "design") {
        retainedDesignGroups.push(group.key);
        for (const need of group.design) allocate(component.parts[need.part], need.colour, need.count);
        continue;
      }
      if (i >= component.firstSingleton) {
        const row = remaining.get(component.parts[group.needs[0].part])!;
        if (!row.has(colour) && row.size) colour = Math.min(...row.keys());
      }
      groupColours[group.key] = colour;
      for (const need of group.needs) allocate(component.parts[need.part], colour, need.count);
    }
  }
  const ordered = [...missing.values()].sort((a, b) => a.part.localeCompare(b.part, "en") || a.colour - b.colour);
  return { missingCount: ordered.reduce((n, line) => n + line.count, 0), missing: ordered, fixedMissing, groupColours, retainedDesignGroups };
}
