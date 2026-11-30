// Parametric standing platforms. The modeller looks towards +Z: the fridge meets the max-Z face.
import { courseSteps, displayLayout } from "./display-layout";
import { checkLibraryCandidate } from "../library-checks";
import type { Catalogue, Placement, Rot } from "../types";
import type { BaseCandidate } from "./types";

export type BaseStyle = "arch" | "garden" | "stairs" | "frame" | "eaves";
export interface BaseOptions {
  style: BaseStyle;
  figures: 1 | 2 | 3;
  tall?: boolean;
  /** The alternate palette has the same placement geometry. */
  alternatePalette?: boolean;
}

const styles: Record<BaseStyle, { name: string; colours: number[][] }> = {
  arch:   { name: "拱门", colours: [[19, 19, 70, 14], [71, 71, 1, 322]] },
  garden: { name: "小花坛", colours: [[70, 2, 27, 29], [19, 2, 27, 25]] },
  stairs: { name: "彩虹台阶", colours: [[322, 1, 25, 14], [29, 320, 25, 14]] },
  frame:  { name: "小相框", colours: [[322, 19, 25, 14], [19, 15, 29, 320]] },
  eaves:  { name: "小屋檐", colours: [[2, 19, 320, 4], [322, 15, 1, 73]] },
};

const stripLengths = [8, 6, 4, 3, 2, 1];
const strips = {
  brick: { 1: "3005", 2: "3004", 3: "3622", 4: "3010", 6: "3009", 8: "3008" },
  plate: { 1: "3024", 2: "3023", 3: "3623", 4: "3710", 6: "3666", 8: "3460" },
} satisfies Record<string, Record<number, string>>;

function buildBase(options: BaseOptions, catalogue: Catalogue): BaseCandidate {
  const { style, figures, tall = false, alternatePalette = false } = options;
  if (!Number.isInteger(figures) || figures < 1 || figures > 3) throw new RangeError("底座适合 1–3 个人仔");
  const rimmed = style === "garden";
  const size = figures === 1 ? "A" : "B";
  // Single-person models have a decorative margin. The tray has an extra stud of rim on each side.
  const width = rimmed ? 4 * figures + 2 : Math.max(6, 4 * figures);
  // A two-stud-thick garden wall carries the entire flower crown, keeping the tray clear.
  const depth = rimmed ? 6 : 4;
  const wallDepth = rimmed ? 2 : 1;
  const back = depth - 1;
  const [floor, wall, trim, accent] = styles[style].colours[Number(alternatePalette)];
  const courses = new Map<number, Placement[]>();
  function add(part: string, x: number, z: number, layer: number, colour: number, region: string, rot: Rot = 0) {
    if (!catalogue.parts.has(part)) throw new Error(`缺少目录零件 ${part}`);
    const pieces = courses.get(layer) ?? [];
    pieces.push({ part, x, z, layer, colour, region, rot });
    courses.set(layer, pieces);
  }
  // Cover a horizontal line with ordinary catalogue bricks or plates, longest supported size first.
  function row(kind: keyof typeof strips, length: number, x: number, z: number, layer: number, colour: number, region: string) {
    const ids: Record<number, string> = strips[kind];
    for (const span of stripLengths) {
      while (length >= span) {
        add(ids[span], x, z, layer, colour, region);
        length -= span;
        x += span;
      }
    }
  }

  if (rimmed) {
    // Run each plate from front to back. Even the 14×6 tray needs just four plates on the table.
    for (let x = 0; x < width; x += 4) {
      add(width - x >= 4 ? "3032" : "3795", x, 0, 0, floor, "deck", 90);
    }
  } else {
    for (let x = 0; x < width;) {
      const span = width - x === 8 || width - x === 4 ? 4 : 6;
      add(span === 4 ? "3031" : "3032", x, 0, 0, floor, "deck");
      x += span;
    }
  }

  if (!rimmed && width > 6) {
    // The lower deck splits at x=4 (8 wide) or x=6 (12 wide). The front two rows form
    // one level standing surface, with their joints offset from the plates beneath them.
    add("3034", 0, 0, 1, floor, "deck-bridge");
    if (width === 12) add("3020", 8, 0, 1, floor, "deck-bridge");
  }

  // The patch is taken only from coplanar rectangular brick sides. Two brick courses cover
  // 19.2 mm. The arch uses a taller, narrower rectangle on the unbroken side of its left pier.
  let magnetX = Math.floor((width - 3) / 2);
  let magnetWidth = 3;
  let magnetHeight = 6;

  if (style === "arch") {
    magnetX = 0;
    magnetWidth = 2;
    magnetHeight = 9;
    const shoulder = tall ? 13 : 10;
    for (let layer = 1; layer < shoulder; layer += 3) {
      for (const x of [0, width - 2]) add("3004", x, back, layer, wall, "stone");
    }
    // Inverted slopes curve the underside of the opening. Each bears on its outer stud, and
    // both studs on top tie it to the lintel.
    add("3005", 0, back, shoulder, wall, "stone");
    add("3665", 1, back, shoulder, wall, "stone", 90);
    add("3665", width - 3, back, shoulder, wall, "stone", 270);
    add("3005", width - 1, back, shoulder, wall, "stone");
    if (width <= 8) {
      row("plate", width, 0, back, shoulder + 3, trim, "lintel");
    } else {
      row("plate", 2, 0, back, shoulder + 3, trim, "lintel");
      row("plate", 8, 2, back, shoulder + 3, trim, "lintel");
      row("plate", 2, width - 2, back, shoulder + 3, trim, "lintel");
    }
    const cap = width > 8 ? 8 : 2;
    row("plate", cap, (width - cap) / 2, back, shoulder + 4, accent, "crown");
  }

  if (style === "stairs") {
    const tiers = tall ? 4 : 3;
    // A series of shrinking courses makes a single, solid flight of steps in elevation.
    const stride = Math.max(1, Math.floor(width / tiers));
    for (let i = 0; i < tiers; i++) {
      const x = i * stride;
      const layer = 1 + 3 * i;
      const colours = [wall, floor, trim, accent];
      row("brick", width - x, x, back, layer, colours[i], `step-${i}`);
      if (i < tiers - 1) row("plate", stride, x, back, layer + 3, 15, "treads");
    }
    magnetX = Math.max(stride, magnetX);
  }

  if (style === "frame" || style === "eaves") {
    row("brick", width, 0, back, 1, wall, "sill");
    // Offset the seam on wide walls. The full run at the bottom also ties together the floor panels.
    const reverse = width > 8;
    const offset = reverse ? width - 8 : 0;
    row("brick", offset, 0, back, 4, wall, "sill");
    row("brick", width - offset, offset, back, 4, wall, "sill");
  }

  if (style === "garden") {
    // The back wall is a pair of staggered courses two studs deep. All flowers stay above it.
    const spans = width === 6 ? [6] : width === 10 ? [6, 4] : [6, 6, 2];
    for (const layer of [1, 4]) {
      let x = 0;
      for (const span of layer === 1 ? spans : [...spans].reverse()) {
        add(span === 6 ? "2456" : span === 4 ? "3001" : "3003", x, back - 1, layer, wall, "sill");
        x += span;
      }
    }
    // The two ends wrap around the corners; the front rail fits between them.
    for (const x of [0, width - 1]) add("3710", x, 0, 1, floor, "rim", 90);
    row("plate", width - 2, 1, 0, 1, floor, "rim");
    // Each bloom spans the two studs of a leaf. A contrasting centre and the tiny bud between
    // the open flowers keep the silhouette readable from the front and from above.
    for (const [i, x] of [0, width - 2].entries()) {
      const high = tall === (i === 0);
      const leaf = high ? 10 : 8;
      let bloom = leaf;
      if (figures === 3) {
        add(high ? "3004" : "3023", x, back, 7, trim, "leaves");
      } else {
        add(high ? "3005" : "3024", x + i, back, 7, wall, "stalks");
        add("3023", x, back, leaf, trim, "leaves");
        bloom++;
      }
      add("4032", x, back - 1, bloom, i === 0 ? accent : 29, `petals-${i}`);
      add("3024", x + 1 - i, back - 1, bloom + 1, 14, "pollen");
    }
    if (figures < 3) add("6141", Math.floor(width / 2), back, 7, 14, "bud");
  }

  if (style === "frame") {
    const lintel = tall ? 16 : 13;
    const posts = width > 8 ? [0, width / 2 - 1, width - 1] : [0, width - 1];
    for (let layer = 7; layer < lintel; layer += 3) {
      for (const x of posts) add(x === width / 2 - 1 ? "3004" : "3005", x, back, layer, trim, "frame");
    }
    if (width > 8) {
      // A double frame has a mullion under the meeting ends of its two top rails.
      for (const x of [0, width / 2]) row("brick", width / 2, x, back, lintel, trim, "frame");
    } else {
      row("brick", width, 0, back, lintel, trim, "frame");
    }
    if (width > 8) add("2431", width / 2 - 2, back, lintel + 3, accent, "crest");
    else for (const x of [0, width - 2]) add("3069", x, back, lintel + 3, accent, "corners");
  }

  if (style === "eaves") {
    // Two-stud-deep eaves project one stud over the shelf. The roof slopes rise towards its centre.
    for (let x = 0; x < width;) {
      const span = Math.min(width - x, 6);
      const plate = ({ 2: "3022", 4: "3020", 6: "3795" } as Record<number, string>)[span];
      add(plate, x, back - 1, 7, trim, "eaves");
      x += span;
    }
    add("3040", 0, back, 8, accent, "gable", 270);
    row("brick", width - 4, 2, back, 8, accent, "gable");
    add("3040", width - 2, back, 8, accent, "gable", 90);
    row(tall ? "brick" : "plate", width - 4, 2, back, 11, trim, "ridge");
  }

  const steps = courseSteps(courses);
  const pieces = steps.flat().length;
  const openDeckDepth = figures > 1 || style === "eaves" ? 2 : depth - wallDepth;
  return {
    model: {
      id: `base-${size.toLowerCase()}-${style}`,
      name: `${figures === 1 ? "" : figures === 2 ? "双人" : "三人"}${styles[style].name}冰箱贴底座`,
      theme: "冰箱贴底座", steps, difficulty: pieces <= 12 ? 1 : 2,
    },
    category: "base", size, style, variant: `${figures}p-${tall ? "tall" : "low"}-${alternatePalette ? "cool" : "warm"}`,
    figures, width, depth, maxPieces: 20, wallDepth,
    magnet: {
      face: "maxZ", x: magnetX, layer: 1, widthStuds: magnetWidth, heightPlates: magnetHeight,
      suggestion: "建议直径 10 毫米钕磁片，规格与粘接待验证", verification: "待验证",
    },
    loadVerification: "待验证",
    ...(rimmed
      ? { figureFootprintCm: { width: (width - 2) * 8 / 10, depth: (depth - wallDepth - 1) * 8 / 10 } }
      : { figureFootprintCm: { width: width * 8 / 10, depth: openDeckDepth * 8 / 10 }, rimmedPlatform: false }),
  };
}

export function generateBase(options: BaseOptions, catalogue: Catalogue): BaseCandidate {
  const candidate = buildBase(options, catalogue);
  const check = checkLibraryCandidate(candidate, catalogue);
  if (!check.ok) throw new RangeError(check.errors.map(error => error.message).join("；"));
  return candidate;
}

export function baseCandidates(catalogue: Catalogue): BaseCandidate[] {
  const candidates: BaseCandidate[] = [];
  for (const style of Object.keys(styles) as BaseStyle[]) {
    for (const figures of [1, style === "stairs" ? 3 : 2] as const) {
      for (const tall of [false, true]) {
        for (const alternatePalette of [false, true]) {
          candidates.push(buildBase({ style, figures, tall, alternatePalette }, catalogue));
        }
      }
    }
  }
  return candidates;
}

export type FridgeStyle = "podium" | "bench" | "stage" | "window" | "tree";
const fridgeNames: Record<FridgeStyle, [string, string]> = {
  podium: ["迷你领奖台", "三人冠军领奖台"],
  bench: ["公园小长椅", "双人木长椅"],
  stage: ["红幕小舞台", "星光双人舞台"],
  window: ["晴天小窗台", "双扇彩窗台"],
  tree: ["苹果树下", "两棵小树"],
};

/** A magnet shelf has its back against maxZ, with the shelf projecting into the front two or three rows. */
export function themedFridgeBase(style: FridgeStyle, wide: boolean, alternate: boolean): BaseCandidate {
  const { add, model } = displayLayout();
  const figures = wide ? (style === "podium" ? 3 : 2) : 1;
  const width = wide ? 4 * figures : 6;
  const depth = 4;
  const back = depth - 1;
  let wallDepth = 1;
  let patchX = Math.floor((width - 3) / 2), patchWidth = 3, patchHeight = 6;
  const deckColour = style === "tree" || style === "bench" ? (alternate ? 19 : 27)
    : style === "stage" ? 72 : style === "window" ? (alternate ? 73 : 322) : 71;
  for (let x = 0; x < width;) {
    const span = width === 8 ? 4 : 6;
    add(span === 6 ? "3032" : "3031", x, 0, 0, deckColour, "deck");
    x += span;
  }
  if (wide && style !== "stage") {
    add("3460", 0, 0, 1, deckColour, "deck-bridge");
    if (width === 12) add("3710", 8, 0, 1, deckColour, "deck-bridge");
  }
  const singleRowBrick = wide ? "3008" : "3009";
  const singleRowPlate = wide ? "3460" : "3666";
  const doubleRowPlate = wide ? "3034" : "3795";

  if (style === "podium") {
    // Second place, first place, third place. The broad edition has a four-stud place per winner.
    wallDepth = 2;
    const span = width / 3;
    const block = wide ? "3001" : "3003";
    const cap = wide ? "3020" : "3022";
    for (const [i, height] of [2, 3, 1].entries()) {
      const colour = [alternate ? 73 : 71, 14, alternate ? 70 : 25][i];
      for (let n = 0; n < height; n++) add(block, i * span, 2, 1 + 3 * n, colour, `place-${i}`);
      add(cap, i * span, 2, 1 + 3 * height, alternate ? 15 : 19, "caps");
    }
    patchX = span;
    patchWidth = wide ? 3 : 2;
    patchHeight = wide ? 6 : 9;
  }

  if (style === "bench") {
    const wood = alternate ? 19 : 70, frame = alternate ? 1 : 72;
    // Two free-standing ends carry the seat, with a central rear post and an open backrest.
    for (const x of [0, width - 1]) add("3004", x, 1, 1, frame, "feet", 90);
    if (wide) add("3004", 4, 1, 1, frame, "feet", 90);
    for (const layer of [1, 4]) add("3010", (width - 4) / 2, back, layer, frame, "post");
    add(doubleRowPlate, 0, 1, 4, wood, "display-deck");
    add(singleRowPlate, 0, back, 7, wood, "lower-slat");
    for (const x of [1, width - 2]) add("3005", x, back, 8, frame, "uprights");
    add(singleRowBrick, 0, back, 11, wood, "backrest");
    if (!wide) for (const x of [0, width - 1]) add("3023", x, 1, 5, frame, "arms", 90);
  }

  if (style === "stage") {
    const curtains = alternate ? 4 : 320, valance = alternate ? 320 : 4;
    // The front plinth on the wide stage spans its lower deck joint at x=4.
    add("2456", 0, 0, 1, 19, "plinth");
    if (wide) add("3003", 6, 0, 1, 19, "plinth");
    add(doubleRowPlate, 0, 0, 4, 70, "display-deck");
    for (const layer of [1, 4]) add(singleRowBrick, 0, back, layer, curtains, "backdrop");
    for (const x of [0, width - 2]) {
      add("3003", x, back - 1, 7, curtains, "curtains");
      add("3004", x === 0 ? 0 : width - 1, back - 1, 10, 14, "curtain-ties", 90);
      add("3003", x, back - 1, 13, valance, "curtain-folds");
    }
    add(singleRowBrick, 0, back, 16, valance, "valance");
    // Bright bulbs sit on the curtain rail far above the standing platform.
    for (const x of wide ? [0, 2, 5, 7] : [1, 4]) add("3024", x, back, 19, 14, "bulbs");
  }

  if (style === "window") {
    const trim = alternate ? 1 : 2, sill = alternate ? 25 : 19;
    for (const layer of [1, 4]) add(singleRowBrick, 0, back, layer, sill, "wall");
    add(doubleRowPlate, 0, back - 1, 7, trim, "windowsill");
    const posts = wide ? [0, 3, 4, 7] : [0, 2, 5];
    for (const x of posts) add("3005", x, back, 8, 15, "mullions");
    add(singleRowPlate, 0, back, 11, 15, "transom");
    if (wide) {
      for (const x of [0, 3, 7]) add(x === 3 ? "3004" : "3005", x, back, 12, trim, "shutters");
    } else {
      for (const x of [0, 5]) add("3005", x, back, 12, trim, "shutters");
    }
    add(singleRowPlate, 0, back, 15, trim, "header");
  }

  if (style === "tree") {
    const leaves = alternate ? 27 : 2, fresh = alternate ? 2 : 27;
    patchX = wide ? 1 : 2;
    patchWidth = 2;
    patchHeight = 9;
    for (const layer of [1, 4]) add("3004", patchX, back, layer, 70, "trunk");
    add("3010", patchX - 1, back, 7, 70, "fork");
    const centre = wide ? 0 : 1;
    add("3001", centre, back - 1, 10, leaves, "branches");
    add("2456", 0, back - 1, 13, fresh, "canopy");
    add("3001", 1, back - 1, 16, leaves, "crown");
    add("3004", 2, back - 1, 19, fresh, "treetop");
    for (const x of [0, 5]) add("3024", x, back - 1, 16, 4, "fruit");
    if (wide) {
      for (const layer of [1, 4]) add("3004", 6, back, layer, 70, "sapling");
      add("3622", 5, back, 7, leaves, "sapling-foliage");
      add("3023", 6, back, 10, fresh, "sapling-tip");
    }
  }

  const family = `base-${style}`;
  const variantLabel = `${width}×${depth} · ${figures} 人`;
  const id = `${family}-${width}x${depth}`;
  const deckW = style === "bench" && !wide ? 4 : width;
  const deckD = wide && (style === "podium" || style === "window" || style === "tree") ? 1 : 2;
  return {
    category: "base", style, size: wide ? "B" : "A", series: "D", family, variantLabel, figures, width, depth,
    variant: alternate ? "alternate" : "classic", maxPieces: 20, wallDepth,
    model: model(id, fridgeNames[style][Number(wide)] + "冰箱贴底座", "冰箱贴底座"),
    magnet: { face: "maxZ", x: patchX, layer: 1, widthStuds: patchWidth, heightPlates: patchHeight,
      suggestion: "建议直径 10 毫米钕磁片，规格与粘接待验证", verification: "待验证" },
    loadVerification: "待验证",
    figureFootprintCm: { width: deckW * 8 / 10, depth: deckD * 8 / 10 },
    rimmedPlatform: false,
  };
}
