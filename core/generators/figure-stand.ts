// Parametric blind-box figure stands (10 desktop + 4 braced fridge-magnet tiers).
// All dimensions come from FIGURE_STAND_SPEC so real measured figure sizes regenerate every model in one edit.
import { displayLayout } from "./display-layout";
import { FIGURE_MIN_CLEARANCE_PLATES } from "../library-checks";
import type { Catalogue } from "../types";
import type { BaseCandidate, LibraryCandidate, UtilityCandidate } from "./types";

export const FIGURE_STAND_SPEC = {
  medium: { clearW: 8, clearD: 6, clearanceCm: 10.5, minClearancePlates: FIGURE_MIN_CLEARANCE_PLATES, maxPieces: 30, tallMaxPieces: 40 },
  large: { clearW: 10, clearD: 8, clearanceCm: 10.5, minClearancePlates: FIGURE_MIN_CLEARANCE_PLATES, maxPieces: 40, tallMaxPieces: 50 },
  referenceFigureHeightCm: 9.0,
  minTallBackdropCm: 6.0,
} as const;

export type FigureStandTier = "medium" | "large";

function studCm(studs: number): number {
  return Math.round(studs * 8) / 10;
}

function plateCm(plates: number): number {
  return Number((plates * 0.32).toFixed(1));
}

/** Add a flat tiled 8x6 (medium) or 10x8 (large) floor + tiles + 1-brick anti-slip rim at baseLayer. */
function buildRimmedDeck(
  add: ReturnType<typeof displayLayout>["add"],
  tier: FigureStandTier,
  baseLayer: number,
  colours: { floor: number; tile: number; rim: number },
  elevatedLarge = false,
) {
  const { clearW, clearD } = FIGURE_STAND_SPEC[tier];
  const width = clearW + 2;
  const depth = clearD + 2;

  if (tier === "medium") {
    // 10x8 floor: two 6x4 + two 4x4 plates
    add("3032", 0, 0, baseLayer, colours.floor, "deck");
    add("3031", 6, 0, baseLayer, colours.floor, "deck");
    add("3032", 0, 4, baseLayer, colours.floor, "deck");
    add("3031", 6, 4, baseLayer, colours.floor, "deck");
    // 8x6 flat tile deck (x=1..8, z=1..6): six 4x2 tiles lock every seam
    for (const z of [1, 3, 5]) {
      add("87079", 1, z, baseLayer + 1, colours.tile, "standing-tile");
      add("87079", 5, z, baseLayer + 1, colours.tile, "standing-tile");
    }
    // 4-sided raised anti-slip rim (1 brick tall = 2 plates above tile surface)
    add("3010", 0, 0, baseLayer + 1, colours.rim, "rim");
    add("3009", 4, 0, baseLayer + 1, colours.rim, "rim");
    add("3010", 0, depth - 1, baseLayer + 1, colours.rim, "rim");
    add("3009", 4, depth - 1, baseLayer + 1, colours.rim, "rim");
    add("3009", 0, 1, baseLayer + 1, colours.rim, "rim", 90);
    add("3009", width - 1, 1, baseLayer + 1, colours.rim, "rim", 90);
    return { width, depth, clearW, clearD, deckTileLayer: baseLayer + 1, rimTop: baseLayer + 4 };
  }

  // Always use 4 plinth beams on layer 0 for large 12x10 decks so step 1 has <=4 pieces and every
  // deck plate in step 2..3 rests cleanly on step 1 (zero floating ground plates).
  add("2456", 0, 1, baseLayer, colours.rim, "plinth");
  add("2456", 6, 1, baseLayer, colours.rim, "plinth");
  add("2456", 0, 7, baseLayer, colours.rim, "plinth");
  add("2456", 6, 7, baseLayer, colours.rim, "plinth");
  const deck = baseLayer + 3;
  void elevatedLarge;
  add("3032", 0, 0, deck, colours.floor, "deck", 90);
  add("3032", 4, 0, deck, colours.floor, "deck", 90);
  add("3032", 8, 0, deck, colours.floor, "deck", 90);
  add("3032", 0, 6, deck, colours.floor, "deck");
  add("3032", 6, 6, deck, colours.floor, "deck");
  // 10x8 flat tile deck (x=1..10, z=1..8): 4 rows x (4x2 + 4x2 + 2x2)
  for (const z of [1, 3, 5, 7]) {
    add("87079", 1, z, deck + 1, colours.tile, "standing-tile");
    add("87079", 5, z, deck + 1, colours.tile, "standing-tile");
    add("3068", 9, z, deck + 1, colours.tile, "standing-tile");
  }
  // 4-sided raised anti-slip rim
  add("3010", 0, 0, deck + 1, colours.rim, "rim");
  add("3008", 4, 0, deck + 1, colours.rim, "rim");
  add("3010", 0, depth - 1, deck + 1, colours.rim, "rim");
  add("3008", 4, depth - 1, deck + 1, colours.rim, "rim");
  add("3008", 0, 1, deck + 1, colours.rim, "rim", 90);
  add("3008", width - 1, 1, deck + 1, colours.rim, "rim", 90);
  return { width, depth, clearW, clearD, deckTileLayer: deck + 1, rimTop: deck + 4 };
}

// ============================================================================
// A. 10 DESKTOP BLIND-BOX FIGURE STANDS (7 with tall >= 6.0 cm backdrops)
// ============================================================================

/** 1. Medium desktop stand with TALL (>=6.7cm) white garden stone archway & flowers (3 new moulds, 31 pcs <= 40). */
export function desktopFigureGarden(): UtilityCandidate {
  const spec = FIGURE_STAND_SPEC.medium;
  const { add, model } = displayLayout();
  const { width, depth, clearW, clearD, deckTileLayer } = buildRimmedDeck(add, "medium", 0, { floor: 27, tile: 19, rim: 2 });
  const back = depth - 1;
  // Twin tall white stone columns rising to layer 19 + 3659 arch spanning x=3..6 + leafy crown at layer 22 (net 21 plates = 6.7cm above tile!)
  for (const layer of [4, 7, 10, 13, 16]) {
    add("3004", 2, back, layer, 15, "pillar");
    add("3004", 6, back, layer, 15, "pillar");
  }
  add("3005", 1, back, 4, 2, "hedge");
  add("3005", 8, back, 4, 2, "hedge");
  add("3659", 3, back, 19, 15, "arch");
  add("3460", 1, back, 22, 27, "crown");
  add("24866", 1, back, 23, 29, "flower");
  add("24866", 8, back, 23, 14, "flower");
  const backdropHeightCm = plateCm(24 - (deckTileLayer + 1)); // 22 plates = 7.0 cm
  return {
    category: "display", series: "F", family: "figstand-desk-garden-m", style: "figure-garden",
    size: "手办中号", variant: "classic", variantLabel: "手办中号 · 高拱门花园",
    width, depth, maxPieces: spec.tallMaxPieces, tallBackdrop: true, backdropHeightCm,
    figureFootprintCm: { width: studCm(clearW), depth: studCm(clearD) },
    figureClearanceCm: spec.clearanceCm,
    figureStand: { tier: "medium", deckTileLayer, minClearancePlates: spec.minClearancePlates, tallBackdrop: true },
    model: model("figstand-desk-garden-m", "花园高拱台", "桌面展示"),
    features: { standType: "desktop", tier: "medium", tallBackdrop: true, backdropHeightCm, clearanceCm: spec.clearanceCm, loadVerification: "待验证" },
  };
}

/** 2. Large desktop stand styled as an elevated starlight stage on plinth feet (0 new moulds, 39 pcs <= 40). */
export function desktopFigureStage(): UtilityCandidate {
  const spec = FIGURE_STAND_SPEC.large;
  const { add, model } = displayLayout();
  const { width, depth, clearW, clearD, deckTileLayer } = buildRimmedDeck(add, "large", 0, { floor: 72, tile: 15, rim: 72 }, true);
  const back = depth - 1;
  add("3004", 0, back, 7, 320, "curtains");
  add("3008", 2, back, 7, 1, "backdrop");
  add("3004", 10, back, 7, 320, "curtains");
  add("3004", 0, back, 10, 4, "curtains");
  add("3009", 3, back, 10, 73, "backdrop");
  add("3004", 10, back, 10, 4, "curtains");
  for (const x of [0, 4, 7, 11]) add("6141", x, back, 13, 14, "bulbs");
  for (const x of [0, 11]) add("6141", x, 0, 7, 14, "bulbs");
  return {
    category: "display", series: "F", family: "figstand-desk-stage-l", style: "figure-stage",
    size: "手办大号", variant: "classic", variantLabel: "手办大号 · 星光舞台",
    width, depth, maxPieces: spec.maxPieces,
    figureFootprintCm: { width: studCm(clearW), depth: studCm(clearD) },
    figureClearanceCm: spec.clearanceCm,
    figureStand: { tier: "large", deckTileLayer, minClearancePlates: spec.minClearancePlates },
    model: model("figstand-desk-stage-l", "大号星光舞台", "桌面展示"),
    features: { standType: "desktop", tier: "large", clearanceCm: spec.clearanceCm, loadVerification: "待验证" },
  };
}

/** 3. Medium desktop stand: bright sky-blue & white cloud dais with curved white side wings (0 new moulds, 26 pcs <= 30).
 *  Replaces old brown terrace so every stand has an unmistakably distinct silhouette. */
export function desktopFigureCloudDais(): UtilityCandidate {
  const spec = FIGURE_STAND_SPEC.medium;
  const { add, model } = displayLayout();
  const { width, depth, clearW, clearD, deckTileLayer } = buildRimmedDeck(add, "medium", 0, { floor: 322, tile: 15, rim: 322 });
  const back = depth - 1;
  // White cloud puffs strictly on the 1-stud side & rear rims (never intruding over x=1..8, z=1..6!)
  add("85984", 0, 2, 4, 15, "cloud", 90);
  add("85984", 0, 5, 4, 15, "cloud", 90);
  add("85984", 9, 2, 4, 15, "cloud", 90);
  add("85984", 9, 5, 4, 15, "cloud", 90);
  add("3010", 3, back, 4, 15, "cloud");
  add("85984", 1, back, 4, 15, "cloud");
  add("85984", 7, back, 4, 15, "cloud");
  add("3004", 4, back, 7, 15, "cloud");
  add("6141", 4, back, 10, 14, "star");
  add("6141", 5, back, 10, 14, "star");
  return {
    category: "display", series: "F", family: "figstand-desk-cloud-m", style: "figure-cloud",
    size: "手办中号", variant: "classic", variantLabel: "手办中号 · 蓝白云朵台",
    width, depth, maxPieces: spec.maxPieces,
    figureFootprintCm: { width: studCm(clearW), depth: studCm(clearD) },
    figureClearanceCm: spec.clearanceCm,
    figureStand: { tier: "medium", deckTileLayer, minClearancePlates: spec.minClearancePlates },
    model: model("figstand-desk-cloud-m", "云朵手办台", "桌面展示"),
    features: { standType: "desktop", tier: "medium", clearanceCm: spec.clearanceCm, loadVerification: "待验证" },
  };
}

/** 4. Medium desktop stand with TALL (>=7.0cm) apple tree backdrop on back-right (0 new moulds, 30 pcs <= 40). */
export function desktopFigureTree(): UtilityCandidate {
  const spec = FIGURE_STAND_SPEC.medium;
  const { add, model } = displayLayout();
  const { width, depth, clearW, clearD, deckTileLayer } = buildRimmedDeck(add, "medium", 0, { floor: 27, tile: 27, rim: 70 });
  const back = depth - 1;
  // Tall tree trunk rising on back-right (x=7..8, z=back) up to layer 16
  for (const layer of [4, 7, 10, 13]) add("3004", 7, back, layer, 70, "trunk");
  // Stepped lush green canopy strictly on z=back (never intruding over z=1..6 standing deck!)
  add("3009", 4, back, 16, 2, "canopy");
  add("3008", 2, back, 19, 27, "canopy");
  add("3010", 4, back, 22, 2, "canopy");
  add("3004", 5, back, 25, 27, "canopy");
  // Red apples + grass tufts on back-left
  add("6141", 3, back, 22, 4, "fruit");
  add("6141", 8, back, 22, 4, "fruit");
  add("3004", 0, back, 4, 2, "bush");
  add("3040", 2, back, 4, 27, "bush", 90);
  add("6141", 0, back, 7, 14, "flower");
  add("6141", 1, back, 7, 29, "flower");
  const backdropHeightCm = plateCm(28 - (deckTileLayer + 1)); // 26 plates = 8.3 cm!
  return {
    category: "display", series: "F", family: "figstand-desk-tree-m", style: "figure-tree",
    size: "手办中号", variant: "classic", variantLabel: "手办中号 · 高大苹果树",
    width, depth, maxPieces: spec.tallMaxPieces, tallBackdrop: true, backdropHeightCm,
    figureFootprintCm: { width: studCm(clearW), depth: studCm(clearD) },
    figureClearanceCm: spec.clearanceCm,
    figureStand: { tier: "medium", deckTileLayer, minClearancePlates: spec.minClearancePlates, tallBackdrop: true },
    model: model("figstand-desk-tree-m", "大树手办台", "桌面展示"),
    features: { standType: "desktop", tier: "medium", tallBackdrop: true, backdropHeightCm, clearanceCm: spec.clearanceCm, loadVerification: "待验证" },
  };
}

/** 5. Medium desktop stand with TALL (>=7.0cm) vermilion gateway (红门鸟居风) backdrop (0 new moulds, 31 pcs <= 40). */
export function desktopFigureGateway(): UtilityCandidate {
  const spec = FIGURE_STAND_SPEC.medium;
  const { add, model } = displayLayout();
  const { width, depth, clearW, clearD, deckTileLayer } = buildRimmedDeck(add, "medium", 0, { floor: 71, tile: 19, rim: 72 });
  const back = depth - 1;
  add("3005", 1, back, 4, 0, "base");
  add("3005", 8, back, 4, 0, "base");
  for (const layer of [7, 10, 13, 16]) {
    add("3005", 1, back, layer, 4, "pillar");
    add("3005", 8, back, layer, 4, "pillar");
  }
  // Lower tie beam across x=1..8 (layer 19), central gold plaque (layer 20..22), upper eaves lintel (layer 23..25)
  add("3460", 1, back, 19, 4, "beam");
  add("3005", 1, back, 20, 4, "pillar");
  add("3005", 8, back, 20, 4, "pillar");
  add("3004", 4, back, 20, 14, "plaque");
  add("3008", 1, back, 23, 4, "lintel");
  add("3666", 2, back, 26, 0, "cap");
  add("54200", 1, back, 26, 0, "cap", 270);
  add("54200", 8, back, 26, 0, "cap", 90);
  const backdropHeightCm = plateCm(28 - (deckTileLayer + 1)); // 26 plates = 8.3 cm!
  return {
    category: "display", series: "F", family: "figstand-desk-gateway-m", style: "figure-gateway",
    size: "手办中号", variant: "classic", variantLabel: "手办中号 · 红门鸟居台",
    width, depth, maxPieces: spec.tallMaxPieces, tallBackdrop: true, backdropHeightCm,
    figureFootprintCm: { width: studCm(clearW), depth: studCm(clearD) },
    figureClearanceCm: spec.clearanceCm,
    figureStand: { tier: "medium", deckTileLayer, minClearancePlates: spec.minClearancePlates, tallBackdrop: true },
    model: model("figstand-desk-gateway-m", "红门手办台", "桌面展示"),
    features: { standType: "desktop", tier: "medium", tallBackdrop: true, backdropHeightCm, clearanceCm: spec.clearanceCm, loadVerification: "待验证" },
  };
}

/** 6. Medium desktop stand with TALL (>=6.7cm) white bay-window backdrop & sunny sky panes (0 new moulds, 33 pcs <= 40). */
export function desktopFigureWindow(): UtilityCandidate {
  const spec = FIGURE_STAND_SPEC.medium;
  const { add, model } = displayLayout();
  const { width, depth, clearW, clearD, deckTileLayer } = buildRimmedDeck(add, "medium", 0, { floor: 19, tile: 15, rim: 19 });
  const back = depth - 1;
  add("3008", 1, back, 4, 15, "sill");
  for (const layer of [7, 10, 13, 16]) {
    add("3005", 1, back, layer, 15, "frame");
    add("3005", 5, back, layer, 15, "mullion");
    add("3005", 8, back, layer, 15, "frame");
  }
  add("3460", 1, back, 19, 15, "transom");
  add("3008", 1, back, 20, 322, "cornice");
  add("6141", 2, back, 23, 14, "sun");
  add("6141", 7, back, 23, 14, "sun");
  const backdropHeightCm = plateCm(24 - (deckTileLayer + 1)); // 22 plates = 7.0 cm!
  return {
    category: "display", series: "F", family: "figstand-desk-window-m", style: "figure-window",
    size: "手办中号", variant: "classic", variantLabel: "手办中号 · 飘窗高窗台",
    width, depth, maxPieces: spec.tallMaxPieces, tallBackdrop: true, backdropHeightCm,
    figureFootprintCm: { width: studCm(clearW), depth: studCm(clearD) },
    figureClearanceCm: spec.clearanceCm,
    figureStand: { tier: "medium", deckTileLayer, minClearancePlates: spec.minClearancePlates, tallBackdrop: true },
    model: model("figstand-desk-window-m", "飘窗手办台", "桌面展示"),
    features: { standType: "desktop", tier: "medium", tallBackdrop: true, backdropHeightCm, clearanceCm: spec.clearanceCm, loadVerification: "待验证" },
  };
}

/** 7. Medium desktop minimalist L-corner gallery plinth (0 new moulds, 28 pcs <= 30, distinct L-corner silhouette). */
export function desktopFigureCorner(): UtilityCandidate {
  const spec = FIGURE_STAND_SPEC.medium;
  const { add, model } = displayLayout();
  const { width, depth, clearW, clearD, deckTileLayer } = buildRimmedDeck(add, "medium", 0, { floor: 15, tile: 15, rim: 0 });
  const back = depth - 1;
  // Asymmetric modernist L-wall hugging the back-left corner only (z=back x=0..5 + x=0 z=3..6), with red & yellow art tiles!
  add("3009", 0, back, 4, 15, "wall");
  add("3010", 0, 3, 4, 15, "wall", 90);
  add("3009", 0, back, 7, 15, "wall");
  add("3010", 0, 3, 7, 15, "wall", 90);
  add("3010", 0, back, 10, 4, "art");
  add("3004", 4, back, 10, 14, "art");
  add("3622", 0, 4, 10, 1, "art", 90);
  add("3666", 0, back, 13, 0, "cap");
  add("3623", 0, 4, 13, 0, "cap", 90);
  return {
    category: "display", series: "F", family: "figstand-desk-corner-m", style: "figure-corner",
    size: "手办中号", variant: "classic", variantLabel: "手办中号 · 转角画廊",
    width, depth, maxPieces: spec.maxPieces,
    figureFootprintCm: { width: studCm(clearW), depth: studCm(clearD) },
    figureClearanceCm: spec.clearanceCm,
    figureStand: { tier: "medium", deckTileLayer, minClearancePlates: spec.minClearancePlates },
    model: model("figstand-desk-corner-m", "转角画廊台", "桌面展示"),
    features: { standType: "desktop", tier: "medium", clearanceCm: spec.clearanceCm, loadVerification: "待验证" },
  };
}

/** 8. Large desktop stand with TALL (>=7.0cm) crimson velvet theater curtains & gold marquee (0 new moulds, 45 pcs <= 50). */
export function desktopFigureCurtain(): UtilityCandidate {
  const spec = FIGURE_STAND_SPEC.large;
  const { add, model } = displayLayout();
  const { width, depth, clearW, clearD, deckTileLayer, rimTop } = buildRimmedDeck(add, "large", 0, { floor: 70, tile: 19, rim: 320 }, true);
  const back = depth - 1;
  // Twin tall crimson curtain columns rising 21 plates (6.7+ cm) above tile deck + golden marquee bridge (47 pcs <= 50)
  for (const offset of [0, 3, 6, 9, 12]) {
    add("3004", 0, back, rimTop + offset, 320, "curtains");
    add("3004", 10, back, rimTop + offset, 320, "curtains");
  }
  add("3008", 2, back, rimTop, 1, "backdrop");
  add("3008", 2, back, rimTop + 3, 1, "backdrop");
  add("3010", 0, back, rimTop + 15, 4, "valance");
  add("3008", 4, back, rimTop + 15, 4, "valance");
  add("3010", 0, back, rimTop + 18, 14, "marquee");
  add("3008", 4, back, rimTop + 18, 14, "marquee");
  add("6141", 2, back, rimTop + 21, 15, "bulbs");
  add("6141", 5, back, rimTop + 21, 15, "bulbs");
  add("6141", 6, back, rimTop + 21, 15, "bulbs");
  add("6141", 9, back, rimTop + 21, 15, "bulbs");
  const backdropHeightCm = plateCm((rimTop + 22) - (deckTileLayer + 1)); // 24 plates = 7.7 cm!
  return {
    category: "display", series: "F", family: "figstand-desk-curtain-l", style: "figure-curtain",
    size: "手办大号", variant: "classic", variantLabel: "手办大号 · 高幕剧院台",
    width, depth, maxPieces: spec.tallMaxPieces, tallBackdrop: true, backdropHeightCm,
    figureFootprintCm: { width: studCm(clearW), depth: studCm(clearD) },
    figureClearanceCm: spec.clearanceCm,
    figureStand: { tier: "large", deckTileLayer, minClearancePlates: spec.minClearancePlates, tallBackdrop: true },
    model: model("figstand-desk-curtain-l", "红幕高舞台", "桌面展示"),
    features: { standType: "desktop", tier: "large", tallBackdrop: true, backdropHeightCm, clearanceCm: spec.clearanceCm, loadVerification: "待验证" },
  };
}

/** 9. Large desktop stand with TALL (>=7.0cm) castle battlements & twin watchtowers (0 new moulds, 48 pcs <= 50). */
export function desktopFigureCastle(): UtilityCandidate {
  const spec = FIGURE_STAND_SPEC.large;
  const { add, model } = displayLayout();
  const { width, depth, clearW, clearD, deckTileLayer, rimTop } = buildRimmedDeck(add, "large", 0, { floor: 71, tile: 19, rim: 71 }, true);
  const back = depth - 1;
  add("3009", 0, back, rimTop, 71, "wall");
  add("3009", 6, back, rimTop, 71, "wall");
  add("3010", 0, back, rimTop + 3, 72, "wall");
  add("3010", 4, back, rimTop + 3, 71, "wall");
  add("3010", 8, back, rimTop + 3, 72, "wall");
  // Watchtowers on left (x=0..2) and right (x=9..11) rising 21+ plates above deck tile
  for (const offset of [6, 9, 12, 15]) {
    add("3622", 0, back, rimTop + offset, 71, "tower");
    add("3622", 9, back, rimTop + offset, 71, "tower");
  }
  add("3005", 4, back, rimTop + 6, 71, "merlon");
  add("3005", 7, back, rimTop + 6, 71, "merlon");
  add("3005", 0, back, rimTop + 18, 72, "merlon");
  add("3005", 2, back, rimTop + 18, 72, "merlon");
  add("59900", 1, back, rimTop + 18, 1, "spire");
  add("3005", 9, back, rimTop + 18, 72, "merlon");
  add("3005", 11, back, rimTop + 18, 72, "merlon");
  add("59900", 10, back, rimTop + 18, 1, "spire");
  const backdropHeightCm = plateCm((rimTop + 21) - (deckTileLayer + 1)); // 23 plates = 7.4 cm!
  return {
    category: "display", series: "F", family: "figstand-desk-castle-l", style: "figure-castle",
    size: "手办大号", variant: "classic", variantLabel: "手办大号 · 城堡高墙台",
    width, depth, maxPieces: spec.tallMaxPieces, tallBackdrop: true, backdropHeightCm,
    figureFootprintCm: { width: studCm(clearW), depth: studCm(clearD) },
    figureClearanceCm: spec.clearanceCm,
    figureStand: { tier: "large", deckTileLayer, minClearancePlates: spec.minClearancePlates, tallBackdrop: true },
    model: model("figstand-desk-castle-l", "城堡手办台", "桌面展示"),
    features: { standType: "desktop", tier: "large", tallBackdrop: true, backdropHeightCm, clearanceCm: spec.clearanceCm, loadVerification: "待验证" },
  };
}

/** 10. Large desktop stand with TALL (>=7.0cm) sci-fi space airlock bulkhead (uses 2412 x 2, 47 pcs <= 50). */
export function desktopFigureSpace(): UtilityCandidate {
  const spec = FIGURE_STAND_SPEC.large;
  const { add, model } = displayLayout();
  const { width, depth, clearW, clearD, deckTileLayer, rimTop } = buildRimmedDeck(add, "large", 0, { floor: 72, tile: 322, rim: 72 }, true);
  const back = depth - 1;
  for (const offset of [0, 3, 6, 9, 12]) {
    add("3004", 1, back, rimTop + offset, offset === 6 ? 25 : 15, "bulkhead");
    add("3004", 9, back, rimTop + offset, offset === 6 ? 25 : 15, "bulkhead");
  }
  add("54200", 0, back, rimTop, 71, "buttress", 270);
  add("54200", 11, back, rimTop, 71, "buttress", 90);
  add("3010", 1, back, rimTop + 15, 15, "header");
  add("3009", 5, back, rimTop + 15, 15, "header");
  add("3008", 2, back, rimTop + 18, 72, "header");
  add("2412", 2, back, rimTop + 21, 25, "grill");
  add("2412", 8, back, rimTop + 21, 25, "grill");
  add("6141", 5, back, rimTop + 21, 322, "beacon");
  add("6141", 6, back, rimTop + 21, 322, "beacon");
  const backdropHeightCm = plateCm((rimTop + 22) - (deckTileLayer + 1)); // 24 plates = 7.7 cm!
  return {
    category: "display", series: "F", family: "figstand-desk-space-l", style: "figure-space",
    size: "手办大号", variant: "classic", variantLabel: "手办大号 · 太空舱门台",
    width, depth, maxPieces: spec.tallMaxPieces, tallBackdrop: true, backdropHeightCm,
    figureFootprintCm: { width: studCm(clearW), depth: studCm(clearD) },
    figureClearanceCm: spec.clearanceCm,
    figureStand: { tier: "large", deckTileLayer, minClearancePlates: spec.minClearancePlates, tallBackdrop: true },
    model: model("figstand-desk-space-l", "太空舱手办台", "桌面展示"),
    features: { standType: "desktop", tier: "large", tallBackdrop: true, backdropHeightCm, clearanceCm: spec.clearanceCm, loadVerification: "待验证" },
  };
}

// ============================================================================
// B. 4 BRACED FRIDGE-MAGNET BLIND-BOX FIGURE STANDS (MAX 4, ALL CORBEL-BRACED)
// ============================================================================

/** Helper: build one of 4 distinct braced fridge-magnet figure shelves. */
function buildBracedFridgeStand(opts: {
  id: string;
  name: string;
  style: string;
  variantLabel: string;
  colours: { wall: number; wallAlt: number; brace: number; floor: number; tile: number; rim: number };
  corbelKind: "bracket" | "arch" | "balcony" | "wing";
}): BaseCandidate {
  const spec = FIGURE_STAND_SPEC.medium;
  const { add, model } = displayLayout();
  const wallDepth = 1;
  const platformLayer = 9;
  const back = spec.clearD + 1; // z = 7 (depth = 8)
  const c = opts.colours;

  // Base corbel console (minimal 8-piece braced cantilever for arch/balcony/wing so distinct upper outlines fit <=30 pcs!)
  if (opts.corbelKind === "bracket") {
    // 1. Basic minimalist triple-arm dark-grey cantilever console (30 pcs)
    add("2456", 0, back - 1, 0, c.brace, "wall");
    add("3001", 6, back - 1, 0, c.brace, "wall");
    add("3010", 0, back, 3, c.wall, "wall");
    add("3009", 4, back, 3, c.wall, "wall");
    add("3660", 0, back - 2, 3, c.brace, "brace", 0);
    add("3660", 5, back - 2, 3, c.brace, "brace", 0);
    add("3660", 8, back - 2, 3, c.brace, "brace", 0);
    add("2456", 0, 2, 6, c.brace, "brace", 90);
    add("2456", 5, 2, 6, c.brace, "brace", 90);
    add("2456", 8, 2, 6, c.brace, "brace", 90);
    add("3622", 2, back, 6, c.wall, "wall");
    add("3005", 7, back, 6, c.wall, "wall");
  } else {
    // Lean 9-piece braced cantilever (satisfies corbel_brace, dual support on all 4 floor plates, 6x16 magnet face),
    // leaving 5 full pieces (total = 30 <= 30) to sculpt unmistakably distinct upper silhouettes!
    // Layer 0..2: full-width 2x6 + 2x4 wall foot (x=0..9, z=6..7)
    add("2456", 0, back - 1, 0, c.brace, "wall");
    add("3001", 6, back - 1, 0, c.brace, "wall");
    // Layer 3..5: 1x8 back wall (x=1..8, z=7) + twin wide inverted-slope corbels at x=1..2 and x=7..8
    add("3008", 1, back, 3, c.wall, "wall");
    add("3660", 1, back - 2, 3, c.brace, "brace", 0);
    add("3660", 7, back - 2, 3, c.brace, "brace", 0);
    // Layer 6..8: 3 cantilever beams (x=1..2, x=5..6, x=8..9, z=2..7) + middle wall fill (x=3..4, z=7)
    // Check dual support on all 4 floor plates (0..5,0..3), (6..9,0..3), (0..5,4..7), (6..9,4..7):
    //   plate(0..5,0..3) sits on beams x=1..2 AND x=5..6 (2 supporters!)
    //   plate(0..5,4..7) sits on beams x=1..2 AND x=5..6 AND wall x=3..4 (3 supporters!)
    //   plate(6..9,0..3) sits on beams x=5..6 (col 6) AND x=8..9 (cols 8..9) (2 supporters!)
    //   plate(6..9,4..7) sits on beams x=5..6 AND x=8..9 (2 supporters!)
    // Check flat magnet face x=2..7 at z=7:
    //   layer 0..2: 2456 (0..5) + 3001 (6..9) -> full x=0..9
    //   layer 3..5: 3008 (1..8) -> full x=1..8
    //   layer 6..8: beam(1..2) + wall(3..4) + beam(5..6) + ... wait col 7 is empty at layer 6..8!
    //   Use 2456 at x=6..7 instead of x=5..6! Let's check:
    //     beam1: x=0..1, beam2: x=4..5, beam3: x=6..7, beam4: x=8..9 -> or beam1(1..2) + wall(3..4) + beam2(5..6) + wall(7)!
    //   Even leaner (9 pcs): beam1 at x=1..2 (2456), beam2 at x=5..6 (2456), beam3 at x=7..8 (2456), wall at x=3..4 (3004)!
    //   Wait: plate(6..9,0..3) touches beam2(col 6) & beam3(cols 7..8) -> 2 supporters!
    //   plate(0..5,0..3) touches beam1(cols 1..2) & beam2(col 5) -> 2 supporters!
    //   magnet x=2..7 at layer 6..8: col 2 (beam1), cols 3..4 (wall 3004), cols 5..6 (beam2), col 7 (beam3) -> 100% SOLID!
    add("2456", 1, 2, 6, c.brace, "brace", 90);
    add("2456", 5, 2, 6, c.brace, "brace", 90);
    add("2456", 7, 2, 6, c.brace, "brace", 90);
    add("3004", 3, back, 6, c.wall, "wall");
  }

  const { width, depth, clearW, clearD } = buildRimmedDeck(add, "medium", platformLayer, {
    floor: c.floor, tile: c.tile, rim: c.rim,
  });
  // Above deck (base 9 + deck 16 = 25 pcs -> 5 pieces available to reach 30 pcs for unmistakably distinct silhouettes!):
  if (opts.corbelKind === "arch") {
    // 012: Tall vaulted white archway rising 12 plates above the rim (5 pcs -> 30 total!)
    add("3008", 1, back, platformLayer + 4, c.wall, "wall");          // layer 13..15 (completes 6x16 magnet face)
    add("3004", 1, back, platformLayer + 7, c.wall, "pillar");        // left arch pier (layer 16..18)
    add("3004", 7, back, platformLayer + 7, c.wall, "pillar");        // right arch pier (layer 16..18)
    add("3659", 3, back, platformLayer + 7, c.wall, "arch");          // 1x4 curved arch bridge (Wait: 3659 sits at layer 16..18 on top of 3008!)
    add("3008", 1, back, platformLayer + 10, c.wallAlt, "lintel");    // tall crown cornice capping x=1..8 (layer 19..21!)
  } else if (opts.corbelKind === "balcony") {
    // 013: Open elevated front balcony railing with 2-stud end columns + continuous raised front balustrade (5 pcs -> 30 total!)
    add("3008", 1, back, platformLayer + 4, c.rim, "wall");           // layer 13..15 (completes 6x16 magnet face)
    add("3004", 0, 0, platformLayer + 4, c.wallAlt, "post");          // front-left corner column (x=0..1, z=0)
    add("3004", 8, 0, platformLayer + 4, c.wallAlt, "post");          // front-right corner column (x=8..9, z=0)
    add("3008", 1, 0, platformLayer + 7, c.rim, "rail");              // raised open balustrade bar bridging x=1..8 (layer 16..18)
    add("24866", 0, 0, platformLayer + 7, 29, "flower");              // front corner blossom on balcony post
  } else if (opts.corbelKind === "wing") {
    // 014: Tall swept side wings hugging both left & right flanks (x=0 and x=9, z=1..7) + top grille pods (5 pcs -> 30 total!)
    add("3008", 1, back, platformLayer + 4, c.wallAlt, "wall");       // layer 13..15 (completes 6x16 magnet face)
    add("3009", 0, 1, platformLayer + 4, c.brace, "wing", 90);        // tall left side wing wall (x=0, z=1..6, layer 13..15)
    add("3009", 9, 1, platformLayer + 4, c.brace, "wing", 90);        // tall right side wing wall (x=9, z=1..6, layer 13..15)
    add("3040", 0, 4, platformLayer + 7, c.wallAlt, "wing", 0);       // swept left upper wing fin sloping forward (x=0, z=4..5, layer 16..18)
    add("3040", 9, 4, platformLayer + 7, c.wallAlt, "wing", 0);       // swept right upper wing fin sloping forward (x=9, z=4..5, layer 16..18)
  } else {
    // 011: Basic minimalist low flat-back cantilever shelf (30 pcs)
    add("3009", 0, back, platformLayer + 4, c.rim, "wall");
    add("3010", 6, back, platformLayer + 4, c.rim, "wall");
  }

  const magnetX = 2;
  const magnetW = 6;
  return {
    category: "base", series: "F", family: opts.id, style: opts.style,
    size: "figure-medium", variant: "classic", variantLabel: opts.variantLabel,
    figures: 1, width, depth, maxPieces: spec.maxPieces, wallDepth, platformLayer,
    figureFootprintCm: { width: studCm(clearW), depth: studCm(clearD) },
    figureClearanceCm: spec.clearanceCm,
    magnet: {
      face: "maxZ", x: magnetX, layer: 0, widthStuds: magnetW, heightPlates: 16,
      suggestion: "先用轻的公仔试，确认不掉再放手办；建议大面积强磁贴片并做实物承重验证",
      verification: "承重待实物验证",
    },
    loadVerification: "承重待实物验证",
    loadNote: "先用轻的公仔试，确认不掉再放手办",
    model: model(opts.id, opts.name, "冰箱贴底座"),
    features: { standType: "fridge", tier: "medium", clearanceCm: spec.clearanceCm, corbelBraced: true },
  };
}

export function fridgeFigureBracket(): BaseCandidate {
  return buildBracedFridgeStand({
    id: "figstand-fridge-bracket-m",
    name: "手办托架贴",
    style: "figure-bracket",
    variantLabel: "手办中号 · 三臂斜撑贴",
    colours: { wall: 71, wallAlt: 73, brace: 72, floor: 71, tile: 15, rim: 73 },
    corbelKind: "bracket",
  });
}

export function fridgeFigureArch(): BaseCandidate {
  return buildBracedFridgeStand({
    id: "figstand-fridge-arch-m",
    name: "白拱手办贴",
    style: "figure-arch",
    variantLabel: "手办中号 · 拱撑冰箱贴",
    colours: { wall: 15, wallAlt: 19, brace: 15, floor: 19, tile: 15, rim: 19 },
    corbelKind: "arch",
  });
}

export function fridgeFigureBalcony(): BaseCandidate {
  return buildBracedFridgeStand({
    id: "figstand-fridge-balcony-m",
    name: "花窗阳台贴",
    style: "figure-balcony",
    variantLabel: "手办中号 · 阳台斜撑贴",
    colours: { wall: 19, wallAlt: 70, brace: 70, floor: 19, tile: 15, rim: 320 },
    corbelKind: "balcony",
  });
}

export function fridgeFigureWing(): BaseCandidate {
  return buildBracedFridgeStand({
    id: "figstand-fridge-wing-m",
    name: "机甲飞翼贴",
    style: "figure-wing",
    variantLabel: "手办中号 · 双翼斜撑贴",
    colours: { wall: 72, wallAlt: 14, brace: 0, floor: 72, tile: 71, rim: 14 },
    corbelKind: "wing",
  });
}

export function figureStandPhaseACandidates(_catalogue: Catalogue): LibraryCandidate[] {
  return [
    desktopFigureGarden(),
    desktopFigureStage(),
    desktopFigureCloudDais(),
    desktopFigureTree(),
    desktopFigureGateway(),
    desktopFigureWindow(),
    desktopFigureCorner(),
    desktopFigureCurtain(),
    desktopFigureCastle(),
    desktopFigureSpace(),
    fridgeFigureBracket(),
    fridgeFigureArch(),
    fridgeFigureBalcony(),
    fridgeFigureWing(),
  ];
}
