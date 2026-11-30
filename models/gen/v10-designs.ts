// Phase A (v10-G) 16 creative designs + 4 blind-box figure stands = 20 new series.
// Every design is a distinct family (zero overlap with existing 110 families), studs-up, integer-grid.
import { checkModel } from "../../core/checker";
import { figureStandPhaseACandidates } from "../../core/generators/figure-stand";
import type { LibraryCandidate, UtilityCandidate } from "../../core/generators/types";
import type { Catalogue } from "../../core/types";
import { C, p, standsOnTable, toModel, type Design } from "../src/lib";
import { v10UtilityCandidates } from "./v10-utilities";
import { v10BatchB1Designs } from "./v10-batch-b1";
import { v10BatchB2Designs } from "./v10-batch-b2";

export const v10PhaseADesigns: Design[] = [
  // 1. DROPPED #1 re-attempt: Crab with 49668 horizontal pincer teeth + 98138p07 eye tiles on stalks (17 pcs, 4 new)
  {
    id: "v10-crab", name: "红钳小螃蟹", theme: "海洋",
    pieces: [
      // 4 side walking legs (1x3 plates with 2 studs gripping the belly and 1 stud sticking out left/right)
      p("P13", C.orange, -2, 1, 0, "x", "leg"),
      p("P13", C.orange,  1, 1, 0, "x", "leg"),
      p("P13", C.orange, -2, 2, 0, "x", "leg"),
      p("P13", C.orange,  1, 2, 0, "x", "leg"),
      // Belly bridging all legs
      p("P24", C.red,    -1, 1, 1, "x", "body"),
      // Two forward claw arms extending to z=0
      p("P13", C.red,    -1, 0, 2, "z", "arm"),
      p("P13", C.red,     2, 0, 2, "z", "arm"),
      // Main carapace body
      p("B22", C.red,     0, 1, 2, "x", "shell"),
      // Pincer lower blades (49668 horizontal tooth sticking forward to z=-1)
      p("TOOTH", C.red,  -1, -1, 3, "-z", "claw"),
      p("TOOTH", C.red,   2, -1, 3, "-z", "claw"),
      // Upper pincer jaws forming open V-shaped claws (sandwiches TOOTH so total studs = 2!)
      p("C11", C.orange, -1, 0, 4, "-z", "claw"),
      p("C11", C.orange,  2, 0, 4, "-z", "claw"),
      // Sloped back shell + white eye stalks with 98138p07 printed eyes
      p("C12", C.dred,    0, 2, 5, "+z", "shell"),
      p("R11", C.white,   0, 1, 5, undefined, "stalks"),
      p("R11", C.white,   1, 1, 5, undefined, "stalks"),
      p("EYE_T", C.white, 0, 1, 6, "-z", "eye"),
      p("EYE_T", C.white, 1, 1, 6, "-z", "eye"),
    ],
  },

  // 2. Mid-Autumn Red Lantern (v5 Phase C R2): Smooth plump rounded 4x2 red octagonal lantern body (NO protruding square P44 wings!), golden tassel & collars, crisp open 3659 arched handle! (15 pcs, 1 new)
  {
    id: "v10-lantern", name: "中秋红灯笼", theme: "节日",
    pieces: [
      // Narrow golden dangling tassel stem at bottom
      p("R22",   C.yellow, 1, 0, 0, undefined, "tassel"),
      p("RB1",   C.yellow, 1, 0, 1, undefined, "tassel"),
      p("RB1",   C.yellow, 2, 1, 1, undefined, "tassel"),
      // Pinched golden bottom ring collar (2x2)
      p("P22",   C.yellow, 1, 0, 4, undefined, "band"),
      // Flared plump red lantern belly (4x2 smooth outward flare via inverted slopes!)
      p("I22",   C.red,    0, 0, 5, "-x", "lantern-body"),
      p("I22",   C.red,    2, 0, 5, "+x", "lantern-body"),
      // Glowing plump red lantern waist (4x2 with subtle golden central belt accent!)
      p("B24",   C.red,    0, 0, 8, "x", "lantern-body"),
      p("P24",   C.yellow, 0, 0, 11, "x", "band"),
      // Tapered upper red shoulders pinching smoothly back in!
      p("S22",   C.red,    0, 0, 12, "-x", "lantern-body"),
      p("S22",   C.red,    2, 0, 12, "+x", "lantern-body"),
      // Pinched golden top collar + crisp black 3659 arched carrying handle spanning over top!
      p("P22",   C.yellow, 1, 0, 15, undefined, "band"),
      p("P14",   C.yellow, 0, 0, 16, "x", "handle"),
      p("ARCH4", C.black,  0, 0, 17, "x", "handle"),
    ],
  },

  // 3. DROPPED #3 re-attempt (v2): Chubby Sitting Panda with side black arms, black 3005pe1 eye-patch bricks & 49307 round black ears (20 pcs, 4 new)
  {
    id: "v10-panda", name: "坐姿小熊猫", theme: "动物",
    pieces: [
      // Black sitting feet sticking forward (z=0..2) + white belly base
      p("P13",   C.black, 0, 0, 0, "z", "foot"),
      p("P13",   C.black, 2, 0, 0, "z", "foot"),
      p("P12",   C.white, 1, 1, 0, "z", "belly"),
      // Chubby white belly bridging legs
      p("P23",   C.white, 0, 1, 1, "x", "belly"),
      p("B23",   C.white, 0, 1, 2, "x", "belly"),
      // Black paw tips on front of feet
      p("T11",   C.black, 0, 0, 1, undefined, "foot"),
      p("T11",   C.black, 2, 0, 1, undefined, "foot"),
      // Wide black shoulder band with stubby arms sticking out left (-1) and right (3)!
      p("P13",   C.black, -1, 1, 5, "x", "panda-band"),
      p("P12",   C.black, 2, 1, 5, "x", "panda-band"),
      p("B13",   C.black, 0, 2, 5, "x", "panda-band"),
      p("B13",   C.black, 0, 1, 6, "x", "panda-band"),
      // White chin + protruding white snout
      p("P12",   C.white, 0, 1, 9, "z", "head"),
      p("P13",   C.white, 1, 0, 9, "z", "muzzle"),
      p("P12",   C.white, 2, 1, 9, "z", "head"),
      // Face: TWO BLACK 3005pe1 eye bricks = black panda eye patches with crisp white/black printed eyes!
      p("EYE_B", C.black, 0, 1, 10, "-z", "eye"),
      p("B11",   C.white, 1, 1, 10, undefined, "head"),
      p("EYE_B", C.black, 2, 1, 10, "-z", "eye"),
      p("B13",   C.white, 0, 2, 10, "x", "head"),
      p("T11",   C.black, 1, 0, 10, undefined, "nose"),
      // White forehead + two round black 49307 panda ears!
      p("P23",   C.white, 0, 1, 13, "x", "head"),
      p("CT1",   C.black, 0, 1, 14, undefined, "panda-ear"),
      p("T11",   C.white, 1, 1, 14, undefined, "head"),
      p("CT1",   C.black, 2, 1, 14, undefined, "panda-ear"),
    ],
  },

  // 4. DROPPED #4 re-attempt (v3): Flat-faced Ginger Kitten with 3005pe1 eyes, 49668 white cheek whiskers, tall pointed triangular ears & curled tail (23 pcs, 4 new)
  {
    id: "v10-cat", name: "橘色小奶猫", theme: "动物",
    pieces: [
      // White front paws (z=0..2) + orange middle hip
      p("P13",   C.white,  0, 0, 0, "z", "foot"),
      p("P13",   C.white,  2, 0, 0, "z", "foot"),
      p("P12",   C.orange, 1, 1, 0, "z", "body"),
      // Bridging lower body + curled tail base extending to z=3
      p("P12",   C.orange, 0, 1, 1, "z", "body"),
      p("P13",   C.orange, 1, 1, 1, "z", "tail"),
      p("P12",   C.orange, 2, 1, 1, "z", "body"),
      // Sitting chest (white bib in center, ginger sides)
      p("B11",   C.orange, 0, 1, 2, undefined, "body"),
      p("B11",   C.white,  1, 1, 2, undefined, "belly"),
      p("B11",   C.orange, 2, 1, 2, undefined, "body"),
      p("B13",   C.orange, 0, 2, 2, "x", "body"),
      // Tall curled tail rising prominently behind (z=3)
      p("B11",   C.orange, 1, 3, 2, undefined, "tail"),
      p("B11",   C.orange, 1, 3, 5, undefined, "tail"),
      p("C11",   C.white,  1, 3, 8, "+z", "tail-tip"),
      // Flat cat cheek collar with crisp horizontal white whiskers (49668 pointing left & right!)
      p("P23",   C.white,  0, 1, 5, "x", "muzzle"),
      p("TOOTH", C.white, -1, 1, 6, "-x", "whisker"),
      p("P11",   C.pink,   1, 1, 6, undefined, "nose"),
      p("TOOTH", C.white,  2, 1, 6, "+x", "whisker"),
      p("P13",   C.orange, 0, 2, 6, "x", "head"),
      // Flat kitten face: two orange 3005pe1 eye bricks flanking white nose bridge
      p("EYE_B", C.orange, 0, 1, 7, "-z", "eye"),
      p("B11",   C.white,  1, 1, 7, undefined, "muzzle"),
      p("EYE_B", C.orange, 2, 1, 7, "-z", "eye"),
      p("B13",   C.orange, 0, 2, 7, "x", "head"),
      // Tall crisp upright pointed triangular cat ears (1x1 brick + 1x1 inward-angled cheese slope!)
      p("B11",   C.orange, 0, 1, 10, undefined, "ear"),
      p("T11",   C.orange, 1, 1, 10, undefined, "head"),
      p("B11",   C.orange, 2, 1, 10, undefined, "ear"),
      p("C11",   C.orange, 0, 1, 13, "+x", "ear"),
      p("C11",   C.orange, 2, 1, 13, "-x", "ear"),
    ],
  },

  // 5. DROPPED #5 re-attempt (v2): Streamlined Clownfish on low azure wave with 3005pe1 eye + 93273 curve + forked 49668 tail (10 pcs, 4 new)
  {
    id: "v10-fish", name: "珊瑚小丑鱼", theme: "海洋",
    pieces: [
      // Low azure wave pedestal lifting the fish into mid-water
      p("P24",   C.azure,  0, 0, 0, "x", "water"),
      p("P12",   C.mblue,  1, 0, 1, "x", "water"),
      p("P12",   C.mblue,  1, 0, 2, "x", "water"),
      // Sleek 1-stud-thick clownfish swimming left (-X)
      p("P14",   C.orange, 0, 0, 3, "x", "body"),
      p("EYE_B", C.orange, 0, 0, 4, "-z", "eye"),
      p("B11",   C.white,  1, 0, 4, undefined, "stripe-w"),
      p("B11",   C.orange, 2, 0, 4, undefined, "body"),
      // Forked fish tail made of two sandwiched 49668 horizontal tooth plates!
      p("TOOTH", C.orange, 3, 0, 4, "+x", "fin"),
      p("P11",   C.white,  3, 0, 5, undefined, "stripe-w"),
      p("TOOTH", C.orange, 3, 0, 6, "+x", "fin"),
      // Smooth 1x4 double-curved dorsal back (93273) capping nose to tail!
      p("DC14",  C.orange, 0, 0, 7, "x", "body"),
    ],
  },

  // (v10-jellyfish DROPPED in Phase C — logged in models/DROPPED.md: studs-up 63-part catalogue lacks hanging bars/clear bricks; 4 outer posts read as pink pavilion and central stalk reads as pink mushroom/parasol)

  // 7. Halloween Witch Hat with 3942 2x2 tall black cone + orange hatband + gold buckle (9 pcs, 1 new)
  {
    id: "v10-witch-hat", name: "万圣女巫帽", theme: "节日",
    pieces: [
      p("P44",   C.black,  0, 0, 0, undefined, "hat"),
      p("T14",   C.black,  0, 3, 1, "x", "hat"),
      p("T12",   C.black,  0, 1, 1, "z", "hat"),
      p("T12",   C.black,  3, 1, 1, "z", "hat"),
      p("T11",   C.black,  0, 0, 1, undefined, "hat"),
      p("T11",   C.black,  3, 0, 1, undefined, "hat"),
      // Orange hatband + golden front buckle
      p("R22",   C.orange, 1, 1, 1, undefined, "band"),
      p("T12",   C.yellow, 1, 0, 1, "x", "buckle"),
      // Tall pointed 2x2 black cone crown!
      p("CONE2", C.black,  1, 1, 2, undefined, "hat"),
    ],
  },

  // 8. Cheese Pizza Slice with 25269 quarter-round tiles + 24866 basil leaf + pepperoni (12 pcs, 3 new)
  {
    id: "v10-pizza-slice", name: "芝士披萨角", theme: "食物",
    pieces: [
      // Tapered golden pizza base: 2x4 center wedge + 1x2 side cheeks at back (locked by crust & toppings!)
      p("P24", C.yellow, 1, 0, 0, "z", "cheese"),
      p("P12", C.yellow, 0, 2, 0, "z", "cheese"),
      p("P12", C.yellow, 3, 2, 0, "z", "cheese"),
      // Puffy tan crust ridge along back edge (z=3) bridging both side cheeks to center!
      p("C12", C.tan,    0, 3, 1, "+z", "crust"),
      p("C12", C.tan,    2, 3, 1, "+z", "crust"),
      // Quarter-round cheese tiles smoothing the tapered slice edges
      p("TQ1", C.yellow, 0, 2, 1, "-x-z", "cheese"),
      p("TQ1", C.yellow, 3, 2, 1, "+x-z", "cheese"),
      // Red pepperoni slices + green basil flower + melted cheese tip
      p("TR1", C.red,    1, 2, 1, undefined, "pepperoni"),
      p("FLW", C.green,  2, 2, 1, undefined, "lettuce"),
      p("TR1", C.red,    2, 1, 1, undefined, "pepperoni"),
      p("C11", C.yellow, 1, 0, 1, "-z", "cheese"),
      p("C11", C.yellow, 2, 0, 1, "-z", "cheese"),
    ],
  },

  // 9. Alien UFO hovering on tractor beam with 30367 lime dome + 2412 grille engine vents (12 pcs, 3 new)
  {
    id: "v10-ufo", name: "外星飞碟", theme: "太空",
    pieces: [
      // Glowing azure tractor beam base
      p("R22",   C.azure, 1, 1, 0, undefined, "beam"),
      p("RB2",   C.azure, 1, 1, 1, undefined, "beam"),
      // Wide 4x4 metallic saucer disc
      p("P44",   C.lgrey, 0, 0, 4, undefined, "hull"),
      // Grille vents on left/right wings + navigation lights
      p("GR12",  C.dgrey, 0, 1, 5, "z", "engine"),
      p("GR12",  C.dgrey, 3, 1, 5, "z", "engine"),
      p("T12",   C.dgrey, 1, 0, 5, "x", "hull"),
      p("T12",   C.dgrey, 1, 3, 5, "x", "hull"),
      p("R11",   C.yellow, 0, 0, 5, undefined, "light"),
      p("R11",   C.yellow, 3, 0, 5, undefined, "light"),
      p("R11",   C.red,    0, 3, 5, undefined, "light"),
      p("R11",   C.red,    3, 3, 5, undefined, "light"),
      // Smooth lime cockpit dome!
      p("DOME2", C.lime,   1, 1, 5, undefined, "cabin"),
    ],
  },

  // 10. Retro CRT Television (v5 Phase C R2): Big flush glowing 4x2 cyan CRT screen framed cleanly in warm brown wood + right white/red rotary tuning knobs + sleek splayed rabbit-ear antennas on top! (19 pcs, 1 new)
  {
    id: "v10-retro-tv", name: "复古小电视", theme: "日常用品",
    pieces: [
      // Four black corner TV feet
      p("P13",  C.black, 0, 0, 0, "z", "feet"),
      p("P13",  C.black, 5, 0, 0, "z", "feet"),
      // 6x3 warm walnut wooden cabinet base
      p("P26",  C.brown, 0, 0, 1, "x", "case"),
      p("P16",  C.brown, 0, 2, 1, "x", "case"),
      // Cabinet back + BIG FLUSH 3x2 glowing cyan CRT screen clearly visible from 3/4 view + right speaker & rotary tuning dials!
      p("B16",  C.brown, 0, 1, 2, "x", "case"),
      p("B16",  C.brown, 0, 2, 2, "x", "case"),
      p("B11",  C.brown, 0, 0, 2, undefined, "case"),
      p("B13",  C.azure, 1, 0, 2, "x", "screen"),
      p("B11",  C.dgrey, 4, 0, 2, undefined, "button"),
      p("B11",  C.brown, 5, 0, 2, undefined, "case"),
      p("B16",  C.brown, 0, 1, 5, "x", "case"),
      p("B16",  C.brown, 0, 2, 5, "x", "case"),
      p("B11",  C.brown, 0, 0, 5, undefined, "case"),
      p("B13",  C.azure, 1, 0, 5, "x", "screen"),
      p("B11",  C.white, 4, 0, 5, undefined, "button"), // crisp rotary tuning dial!
      p("B11",  C.red,   5, 0, 5, undefined, "button"), // red power dial!
      // Wooden TV cabinet top + top speaker vent grille + central rabbit-ear antenna base with splayed slim cones!
      p("P26",  C.brown, 0, 0, 8, "x", "case"),
      p("P16",  C.brown, 0, 2, 8, "x", "case"),
      p("GR12", C.dgrey, 4, 2, 9, "x", "grill"),
      p("P12",  C.black, 2, 1, 9, "x", "antenna"),
      p("CONE", C.lgrey, 1, 1, 9, undefined, "antenna"),
      p("CONE", C.lgrey, 4, 1, 9, undefined, "antenna"),
    ],
  },

  // 11. Salmon Nigiri Sushi on black tray (10 pcs, 0 new moulds, 100% classes-41)
  {
    id: "v10-sushi", name: "三文鱼寿司", theme: "食物",
    pieces: [
      p("P26", C.black,  0, 0, 0, "x", "tray"),
      // White rice pillow
      p("B23", C.white,  1, 0, 1, "x", "rice"),
      // Green wasabi dab + pink pickled ginger on side of tray
      p("C11", C.lime,   0, 0, 1, "+x", "wasabi"),
      p("T11", C.pink,   5, 0, 1, undefined, "ginger"),
      // Orange salmon slice with black nori seaweed belt across the center
      p("P12", C.orange, 1, 0, 4, "z", "salmon"),
      p("P12", C.black,  2, 0, 4, "z", "nori"),
      p("P12", C.orange, 3, 0, 4, "z", "salmon"),
      p("T12", C.orange, 1, 0, 5, "z", "salmon"),
      p("T12", C.black,  2, 0, 5, "z", "nori"),
      p("T12", C.orange, 3, 0, 5, "z", "salmon"),
    ],
  },

  // 12. Golden Birthday Crown (v4 Phase C): Taller regal 2-plate-thick golden band + 6 tall crowned spires with jewel pearls — cleanly corner-locked ring! (21 pcs, 0 new moulds, classes-41)
  {
    id: "v10-bday-crown", name: "生日小皇冠", theme: "节日",
    pieces: [
      // Solid golden band ring (6x6 with open center, locked cleanly at all 4 corners!)
      p("P16",  C.yellow, 0, 0, 0, "x", "crown"),
      p("P16",  C.yellow, 0, 5, 0, "x", "crown"),
      p("P14",  C.yellow, 0, 1, 0, "z", "crown"),
      p("P14",  C.yellow, 5, 1, 0, "z", "crown"),
      // Corner-locking second golden headband brick wall (height = 3 plates, interlocking at corners!)
      p("B16",  C.yellow, 0, 0, 1, "z", "crown"),
      p("B16",  C.yellow, 5, 0, 1, "z", "crown"),
      p("B14",  C.yellow, 1, 5, 1, "x", "crown"),
      p("B11",  C.yellow, 1, 0, 1, undefined, "crown"),
      p("B12",  C.red,    2, 0, 1, "x", "gem"),
      p("B11",  C.yellow, 4, 0, 1, undefined, "crown"),
      // Continuous locking golden crown rim plate tying all 4 walls into one rigid ring!
      p("P16",  C.yellow, 0, 0, 4, "x", "crown"),
      p("P16",  C.yellow, 0, 5, 4, "x", "crown"),
      p("P14",  C.yellow, 0, 1, 4, "z", "crown"),
      p("P14",  C.yellow, 5, 1, 4, "z", "crown"),
      // Six prominent tall regal golden cone peaks!
      p("CONE", C.yellow, 0, 0, 5, undefined, "crown"),
      p("CONE", C.yellow, 5, 0, 5, undefined, "crown"),
      p("CONE", C.yellow, 0, 5, 5, undefined, "crown"),
      p("CONE", C.yellow, 5, 5, 5, undefined, "crown"),
      p("CONE", C.yellow, 2, 0, 5, undefined, "crown"),
      p("CONE", C.yellow, 3, 5, 5, undefined, "crown"),
      // Sparkling ruby & sapphire crown pearls perched on front spires!
      p("R11",  C.red,    0, 0, 8, undefined, "gem"),
      p("R11",  C.azure,  2, 0, 8, undefined, "gem"),
      p("R11",  C.red,    5, 0, 8, undefined, "gem"),
    ],
  },

  // 13. Ringed Planet Saturn (v3 redo): BIG 4x4 plump orange sphere (11 plates tall!) encircled by a CONTINUOUS CLOSED 6x6 golden ring (1 thin plate thick!) (20 pcs, 1 new)
  {
    id: "v10-saturn", name: "光环土星", theme: "太空",
    pieces: [
      // Dark space pedestal holding Saturn aloft
      p("P22",   C.black,  2, 2, 0, undefined, "base"),
      p("RB2",   C.black,  2, 2, 1, undefined, "stand"),
      // Lower planet hemisphere (4x4 orange base sitting dead-center on 2x2 round stand!)
      p("R22",   C.orange, 2, 2, 4, undefined, "planet"),
      p("P44",   C.orange, 1, 1, 5, undefined, "planet"),
      // Plump 4x4 lower belly (height = 3 plates!)
      p("B24",   C.orange, 1, 2, 6, "x", "planet"),
      p("B12",   C.orange, 2, 1, 6, "x", "planet"),
      p("B12",   C.orange, 2, 4, 6, "x", "planet"),
      // CONTINUOUS CLOSED 8x6 WIDE CREAM-GOLD RING (1 thin plate thick, protruding 2 full studs left & right!)
      p("P24",   C.tan,    1, 0, 9, "x", "ring"),
      p("P24",   C.tan,    1, 4, 9, "x", "ring"),
      p("P23",   C.tan,   -1, 2, 9, "x", "ring"),
      p("P23",   C.tan,    4, 2, 9, "x", "ring"),
      p("P22",   C.orange, 2, 2, 9, undefined, "planet"),
      // Upper 4x4 planet hemisphere (locking the entire continuous ring from above!)
      p("B24",   C.orange, 1, 2, 10, "x", "planet"),
      p("B12",   C.orange, 2, 1, 10, "x", "planet"),
      p("B12",   C.orange, 2, 4, 10, "x", "planet"),
      // Rounded spherical north pole (30367 orange dome! Total sphere height = 12 plates >> 1-plate thin ring!)
      p("DOME2", C.orange, 2, 2, 13, undefined, "planet"),
    ],
  },

  // 14. Classic Steam Locomotive with red cowcatcher, black boiler, chimney & steam puff (16 pcs, 0 new moulds, classes-41)
  {
    id: "v10-steam-train", name: "蒸汽小火车", theme: "交通",
    pieces: [
      // Wheels & chassis
      p("B12", C.black,  0, 0, 0, "z", "wheels"),
      p("B12", C.black,  2, 0, 0, "z", "wheels"),
      p("B12", C.black,  4, 0, 0, "z", "wheels"),
      p("P26", C.red,    0, 0, 3, "x", "hull"),
      // Front red cowcatcher slope + black cylindrical boiler
      p("S22", C.red,    0, 0, 4, "-x", "cowcatcher"),
      p("B22", C.black,  2, 0, 4, undefined, "boiler"),
      // Red/yellow engineer cab at the back (x=4..5)
      p("B12", C.red,    4, 0, 4, "z", "cabin"),
      p("B12", C.red,    5, 0, 4, "z", "cabin"),
      p("B11", C.azure,  4, 0, 7, undefined, "window"),
      p("B11", C.azure,  4, 1, 7, undefined, "window"),
      p("B12", C.red,    5, 0, 7, "z", "cabin"),
      // Cab roof
      p("P23", C.black,  3, 0, 10, "x", "roof"),
      p("T22", C.black,  4, 0, 11, undefined, "roof"),
      // Tall yellow smokestack + white steam puff!
      p("RB1", C.yellow, 2, 0, 7, undefined, "chimney"),
      p("R11", C.white,  2, 0, 10, undefined, "steam"),
      p("R11", C.yellow, 1, 0, 7, undefined, "light"),
    ],
  },

  // 15. Rainbow Xylophone (v2): Graduated staircase rainbow bars (4, 3, 3, 2, 2, 1) + wooden frame & mallet (12 pcs, 0 new moulds, classes-41)
  {
    id: "v10-xylophone", name: "彩虹小木琴", theme: "乐器",
    pieces: [
      // Wooden frame
      p("P26", C.brown,  0, 0, 0, "x", "frame"),
      p("P26", C.brown,  0, 2, 0, "x", "frame"),
      p("B16", C.brown,  0, 1, 1, "x", "frame"),
      p("B16", C.brown,  0, 2, 1, "x", "frame"),
      // 6 graduated rainbow bars (4, 4, 2, 2, 1, 1) for a crisp xylophone staircase!
      p("T14", C.red,    0, 0, 4, "z", "bar-red"),
      p("T14", C.orange, 1, 0, 4, "z", "bar-orange"),
      p("T12", C.yellow, 2, 1, 4, "z", "bar-yellow"),
      p("T12", C.lime,   3, 1, 4, "z", "bar-lime"),
      p("T11", C.azure,  4, 1, 4, undefined, "bar-azure"),
      p("T11", C.blue,   5, 1, 4, undefined, "bar-blue"),
      // Little red mallet head resting beside the short bar
      p("R11", C.red,    5, 0, 1, undefined, "mallet"),
    ],
  },

  // 16. Championship Gold Trophy with flared inverted-slope chalice on black pedestal (11 pcs, 0 new moulds, 100% classes-41)
  {
    id: "v10-trophy", name: "冠军金奖杯", theme: "运动",
    pieces: [
      p("P24", C.black,  0, 0, 0, "x", "base"),
      p("B22", C.black,  1, 0, 1, undefined, "plinth"),
      // Round golden trophy stem
      p("R22", C.yellow, 1, 0, 4, undefined, "stem"),
      p("RB2", C.yellow, 1, 0, 5, undefined, "stem"),
      // Flared golden chalice cup (two opposing 2x2 inverted slopes!)
      p("I22", C.yellow, 0, 0, 8, "-x", "cup"),
      p("I22", C.yellow, 2, 0, 8, "+x", "cup"),
      // Upper golden rim + twin side handle tips
      p("P14", C.yellow, 0, 0, 11, "x", "rim"),
      p("P14", C.yellow, 0, 1, 11, "x", "rim"),
      p("C11", C.yellow, 0, 0, 12, "-x", "handle"),
      p("C11", C.yellow, 3, 0, 12, "+x", "handle"),
      p("T12", C.orange, 1, 0, 12, "x", "rim"),
    ],
  },
];

export function v10PhaseACandidates(catalogue: Catalogue): LibraryCandidate[] {
  const allCreativeDesigns = [...v10PhaseADesigns, ...v10BatchB1Designs, ...v10BatchB2Designs];
  const creative: UtilityCandidate[] = allCreativeDesigns.map(design => {
    const model = toModel(design);
    const { stats } = checkModel(model, catalogue);
    if (!standsOnTable(design.pieces).ok) throw new RangeError(design.id + " 重心超出底面");
    const bounds = stats.bounds!;
    const pieces = stats.pieces;
    const size = pieces <= 12 ? "小堆款" : "标准款";
    return {
      model,
      category: "mini",
      style: model.id,
      variant: "v10",
      series: "F",
      family: model.id,
      variantLabel: size,
      size,
      width: bounds.maxX - bounds.minX + 1,
      depth: bounds.maxZ - bounds.minZ + 1,
      maxPieces: 30,
      features: { source: "原创-v10" },
    };
  });
  return [...figureStandPhaseACandidates(catalogue), ...v10UtilityCandidates(catalogue), ...creative];
}
