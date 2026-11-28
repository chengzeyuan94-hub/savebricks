import type { Catalogue } from "../types";
import { themedFridgeBase, type FridgeStyle } from "./base";
import { displayLayout } from "./display-layout";
import type { LibraryCandidate, UtilityCandidate } from "./types";

/** Each figure has a four-stud-wide, two-stud-deep landing. The top landing of the five-place rack is narrower. */
export function tieredDisplay(figures: 2 | 3 | 4 | 5, alternate = false): UtilityCandidate {
  if (![2, 3, 4, 5].includes(figures)) throw new RangeError("阶梯架适合 2–5 个人仔");
  const capacities = figures === 5 ? [2, 2, 1] : figures === 4 ? [2, 2] : figures === 3 ? [1, 1, 1] : [1, 1];
  const width = Math.max(...capacities) * 4, depth = capacities.length * 2;
  const { add, model } = displayLayout();
  const trim = alternate ? 19 : 15;
  for (let x = 0; x < width; x += 4) {
    add(depth === 6 ? "3032" : "3031", x, 0, 0, trim, "deck", depth === 6 ? 90 : 0);
  }
  const colours = alternate ? [19, 25, 320] : [322, 73, 1];
  for (const [tier, places] of capacities.entries()) {
    const span = places * 4;
    const x = (width - span) / 2, z = tier * 2;
    for (let course = 0; course < tier; course++) {
      if (span === 8) {
        // Offset the joints through the wider riser so its two feet remain joined.
        const start = course % 2 === 0 ? 6 : 2;
        add(start === 6 ? "2456" : "3003", x, z, 1 + course * 3, colours[tier], "riser-" + tier);
        add(start === 6 ? "3003" : "2456", x + start, z, 1 + course * 3, colours[tier], "riser-" + tier);
      } else {
        add("3001", x, z, 1 + course * 3, colours[tier], "riser-" + tier);
      }
    }
    add(span === 8 ? "3034" : "3020", x, z, 1 + 3 * tier, colours[tier], "display-deck");
  }
  return {
    category: "display", series: "D", family: "display-steps", style: "steps", size: `${figures}人`,
    variantLabel: `${figures} 人 · ${capacities.length} 级`, variant: alternate ? "sunset" : "ocean",
    width, depth, maxPieces: 30,
    model: model(`display-steps-${figures}p-${capacities.length}tier`, ["", "", "双人小看台", "三层小看台", "四人观众席", "冠军合影台"][figures], "桌面展示"),
    features: { figures, tierCapacity: capacities, loadVerification: "待验证" },
  };
}

/** Two equal bays per storey. A floor crosses from each outer jamb to the shared centre pier. */
export function displayCabinet(rows: 1 | 2, alternate = false): UtilityCandidate {
  const { add, model } = displayLayout();
  if (rows !== 1 && rows !== 2) throw new RangeError("展示格需要一层或两层");
  const width = 12, depth = 6;
  const shelf = alternate ? 19 : 73;
  const frame = alternate ? 70 : 15;
  const colours = alternate ? [25, 14] : [322, 27];
  function boards(layer: number, floor: boolean) {
    // On each elevated shelf the rear seam is at x=8; the wide plate ties the two bays
    // across their centre wall. Each front board has support at both ends across its full depth.
    for (const x of [0, 6]) add("3032", x, 0, layer, shelf, floor ? "deck" : "shelf");
    if (floor) {
      for (const x of [0, 6]) add("3795", x, 4, layer, shelf, "deck");
    } else {
      add("3034", 0, 4, layer, shelf, "cross-shelf");
      add("3020", 8, 4, layer, shelf, "shelf");
    }
  }
  boards(0, true);
  for (let tier = 0; tier < rows; tier++) {
    const bottom = tier * 13 + 1;
    for (let course = 0; course < 4; course++) {
      const layer = bottom + 3 * course;
      for (const x of [0, 11]) add("3009", x, 0, layer, frame, "jamb", 90);
      add("2456", 5, 0, layer, frame, "mullion", 90);
      for (const [bay, x] of [1, 7].entries()) {
        add("3010", x, 5, layer, colours[(bay + tier) % 2], "back-" + ((bay + tier) % 2));
      }
    }
    boards(bottom + 12, false);
  }
  return {
    category: "display", series: "D", family: "display-cabinet", style: "cabinet", size: `2×${rows}格`,
    variantLabel: `2×${rows} 格 · 开口朝前`, variant: alternate ? "wood" : "sky",
    width, depth, maxPieces: 60,
    model: model(`display-cabinet-2x${rows}`, rows === 1 ? "双格宝贝屋" : "四格宝贝公寓", "桌面展示"),
    features: { columns: 2, rows, clearanceStuds: [4, 5], clearancePlateLayers: 12, loadVerification: "待验证" },
  };
}

export function displayCandidates(_catalogue: Catalogue): LibraryCandidate[] {
  const candidates: LibraryCandidate[] = [];
  const styles: FridgeStyle[] = ["podium", "bench", "stage", "window", "tree"];
  for (const alternate of [false, true]) {
    for (const style of styles) for (const wide of [false, true]) {
      candidates.push(themedFridgeBase(style, wide, alternate));
    }
    for (const figures of [2, 3, 4, 5] as const) candidates.push(tieredDisplay(figures, alternate));
    for (const rows of [1, 2] as const) candidates.push(displayCabinet(rows, alternate));
  }
  return candidates;
}
