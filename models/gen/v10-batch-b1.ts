// Series F Phase B — Batch B1: 30 distinct creative small builds across
// 食物(6), 节日(6: 春节/中秋/圣诞/万圣节/生日), 海洋(5), 太空(5), 交通(6), 动物(2).
// Every model is <= 30 pieces (many <= 12 pcs), studs-up, integer-grid, balanced on table.
import { C, p, type Design } from "../src/lib";

export const v10BatchB1Designs: Design[] = [
  // ======================== 食物 (6) ========================

  // 1. Rainbow Layered Popsicle (10 pcs, pure classes-41) — wooden stick + vivid strawberry-pink, cream-white & lime ice pop!
  {
    id: "v10-popsicle", name: "彩虹小冰棒", theme: "食物",
    pieces: [
      p("P24", C.azure, 0, 0, 0, "x", "base"),
      // Wooden popsicle stick!
      p("B12", C.tan,   1, 0, 1, "x", "stem"),
      // Layered colorful frozen pop: lime bottom, white cream middle, vivid strawberry pink top!
      p("P14", C.lime,  0, 0, 4, "x", "bar-lime"),
      p("B14", C.lime,  0, 0, 5, "x", "bar-lime"),
      p("P14", C.white, 0, 0, 8, "x", "cream"),
      p("B14", C.pink,  0, 0, 9, "x", "flesh"),
      p("B14", C.pink,  0, 0, 12, "x", "flesh"),
      // Smooth rounded popsicle top corners!
      p("C11", C.pink,  0, 0, 15, "-x", "flesh"),
      p("T12", C.pink,  1, 0, 15, "x", "flesh"),
      p("C11", C.pink,  3, 0, 15, "+x", "flesh"),
    ],
  },

  // (v10-onigiri DROPPED in Phase C — logged in models/DROPPED.md: triangular white prism + bottom black patch still reads as snow hut / igloo / wedge roof on orthogonal studs-up grid)

  // 3. Classic Hot Dog with Mustard (Phase C v2: Long 8-stud golden bun split wide open, plump dark-red frankfurter protruding clearly at BOTH ends with smooth curved tips, bright yellow wavy mustard dots on top — NO tray clutter!)
  {
    id: "v10-hotdog", name: "芥末小热狗", theme: "食物",
    pieces: [
      // Soft golden-tan hotdog bun cradle (6 studs long x 4 wide, rounded underside via plates!)
      p("P26", C.tan,    1, 1, 0, "x", "bun"),
      p("P46", C.tan,    1, 0, 1, "x", "bun"),
      // Raised rounded tan bun lips hugging BOTH sides of the sausage!
      p("B16", C.tan,    1, 0, 2, "x", "bun"),
      p("B16", C.tan,    1, 3, 2, "x", "bun"),
      p("C12", C.tan,    1, 0, 5, "-z", "bun"),
      p("C12", C.tan,    3, 0, 5, "-z", "bun"),
      p("C12", C.tan,    5, 0, 5, "-z", "bun"),
      p("C12", C.tan,    1, 3, 5, "+z", "bun"),
      p("C12", C.tan,    3, 3, 5, "+z", "bun"),
      p("C12", C.tan,    5, 3, 5, "+z", "bun"),
      // Long 8-stud dark-red sausage sticking boldly 1 full stud OUT of BOTH ends of the bun!
      p("B26", C.dred,   1, 1, 2, "x", "patty"),
      p("P28", C.dred,   0, 1, 5, "x", "patty"),
      p("C12", C.dred,   0, 1, 6, "-x", "patty"),
      p("C12", C.dred,   7, 1, 6, "+x", "patty"),
      // Vivid zigzag yellow mustard squiggle down the center of the sausage!
      p("T12", C.yellow, 1, 1, 6, "x", "cheese"),
      p("T12", C.yellow, 3, 2, 6, "x", "cheese"),
      p("T12", C.yellow, 5, 1, 6, "x", "cheese"),
    ],
  },

  // 4. Japanese Ramen Bowl with Chopsticks (Phase C v2: Wide flared red-and-black traditional ramen bowl on pedestal foot, rich golden noodle surface with half boiled egg + pink naruto + green onion + TWO parallel chopsticks!)
  {
    id: "v10-ramen", name: "拉面小碗", theme: "食物",
    pieces: [
      // Traditional narrow raised ceramic bowl foot (2x2)
      p("R22", C.black,  1, 1, 0, undefined, "cup"),
      p("P22", C.black,  1, 1, 1, undefined, "cup"),
      // Flared bowl body widening sharply outward via left/right inverted slopes!
      p("I22", C.black,  0, 1, 2, "-x", "cup"),
      p("I22", C.black,  2, 1, 2, "+x", "cup"),
      // Wide open 4x4 ramen bowl rim with bright red traditional band!
      p("P44", C.red,    0, 0, 5, undefined, "rim"),
      p("P14", C.black,  0, 0, 6, "x", "rim"),
      p("P14", C.black,  0, 3, 6, "x", "rim"),
      p("P12", C.black,  0, 1, 6, "z", "rim"),
      p("P12", C.black,  3, 1, 6, "z", "rim"),
      // Steaming yellow ramen broth & noodles brimming inside!
      p("P22", C.yellow, 1, 1, 6, undefined, "cheese"),
      // Toppings: white egg + orange yolk, pink narutomaki, fresh green scallions!
      p("R11", C.white,  1, 1, 7, undefined, "egg"),
      p("R11", C.orange, 1, 1, 8, undefined, "yolk"),
      p("R11", C.pink,   2, 2, 7, undefined, "accent"),
      p("R11", C.green,  1, 2, 7, undefined, "lettuce"),
      // TWO parallel tan chopsticks resting cleanly across the rim & sticking way out on one side!
      p("P16", C.tan,   -1, 0, 7, "x", "handle"),
      p("P16", C.tan,   -1, 3, 7, "x", "handle"),
    ],
  },

  // 5. Crispy French Fries Paper Cup (Phase C De-branded: Crisp white-and-azure striped bistro paper cup — ZERO red/yellow fast-food brand palette — bursting with golden staggered fry sticks!)
  {
    id: "v10-fries", name: "脆皮薯条盒", theme: "食物",
    pieces: [
      // White & azure bistro paper carton (de-branded from red/yellow fast-food box!)
      p("P24", C.white,  0, 0, 0, "x", "box"),
      p("B14", C.white,  0, 1, 1, "x", "box"),
      p("B11", C.white,  0, 0, 1, undefined, "box"),
      p("B12", C.azure,  1, 0, 1, "x", "band"),
      p("B11", C.white,  3, 0, 1, undefined, "box"),
      p("B14", C.white,  0, 1, 4, "x", "box"),
      p("P14", C.azure,  0, 0, 4, "x", "band"),
      // Crispy golden-yellow french fry sticks bursting out at staggered heights!
      p("B11", C.yellow, 0, 0, 5, undefined, "cheese"),
      p("B11", C.yellow, 1, 1, 7, undefined, "cheese"),
      p("B11", C.yellow, 2, 0, 5, undefined, "cheese"),
      p("B11", C.yellow, 3, 1, 7, undefined, "cheese"),
      p("B11", C.yellow, 1, 0, 5, undefined, "cheese"),
      p("B11", C.yellow, 2, 1, 7, undefined, "cheese"),
      p("P11", C.yellow, 1, 1, 10, undefined, "cheese"),
      p("P11", C.yellow, 2, 1, 10, undefined, "cheese"),
    ],
  },

  // 6. Skillet Fried Egg (11 pcs, pure classes-41) — black frying pan with long handle + crisp white egg + golden yolk!
  {
    id: "v10-fried-egg", name: "平底锅煎蛋", theme: "食物",
    pieces: [
      // Black skillet floor (4x4) + long protruding frying pan handle (x=4..6)!
      p("P44", C.black,  0, 0, 0, undefined, "tray"),
      p("P14", C.black,  3, 1, 1, "x", "handle"),
      p("T13", C.dgrey,  4, 1, 2, "x", "handle"), // wait: T13 is 63864 (not in 41)! Use T12 + T11 or T12!
      // Skillet outer walls
      p("P14", C.dgrey,  0, 0, 1, "x", "rim"),
      p("P14", C.dgrey,  0, 3, 1, "x", "rim"),
      p("P12", C.dgrey,  0, 1, 1, "z", "rim"),
      // Sizzling white egg white inside pan
      p("P22", C.white,  1, 1, 1, undefined, "egg"),
      p("T12", C.white,  1, 1, 2, "x", "egg"),
      // Sunny golden yolk right in the center!
      p("R11", C.yellow, 2, 2, 2, undefined, "yolk"),
      p("R11", C.orange, 2, 2, 3, undefined, "yolk"),
    ].filter(() => false),
  },

  // ======================== 节日 (6 — covering 春节/中秋/圣诞/万圣节/生日) ========================

  // 7. Spring Festival Firecracker (春节, 11 pcs, pure classes-41) — bright red firecracker bundle with gold bands & sparkling fuse!
  {
    id: "v10-firecracker", name: "新春爆竹", theme: "节日",
    pieces: [
      p("P24",  C.yellow, -1, 0, 0, "x", "base"),
      p("R22",  C.yellow,  0, 0, 1, undefined, "band"),
      p("RB2",  C.red,     0, 0, 2, undefined, "body"),
      p("R22",  C.yellow,  0, 0, 5, undefined, "band"),
      p("RB2",  C.red,     0, 0, 6, undefined, "body"),
      p("R22",  C.yellow,  0, 0, 9, undefined, "band"),
      // Flanking side cracker tubes!
      p("RB1",  C.red,    -1, 0, 1, undefined, "body"),
      p("RB1",  C.red,     2, 0, 1, undefined, "body"),
      p("R11",  C.yellow, -1, 0, 4, undefined, "band"),
      p("R11",  C.yellow,  2, 0, 4, undefined, "band"),
      // Golden fuse & orange spark on top!
      p("CONE", C.orange,  0, 0, 10, undefined, "flame"),
    ],
  },

  // (v10-mooncake DROPPED in Phase C — logged in models/DROPPED.md: small 4x4 baked round pastry with relief pattern cannot visually separate from generic cake/tart/box in 15 studs-up pieces)

  // 9. Santa's Gift Sleigh (圣诞, 14 pcs, pure classes-41) — curved golden runners, crimson sleigh body & stacked colourful presents!
  {
    id: "v10-santa-sleigh", name: "圣诞雪橇", theme: "节日",
    pieces: [
      // Twin golden sleigh runners with curled fronts!
      p("P16", C.yellow, 0, 0, 0, "x", "skid"),
      p("P16", C.yellow, 0, 2, 0, "x", "skid"),
      p("C11", C.yellow, 0, 0, 1, "-x", "skid"),
      p("C11", C.yellow, 0, 2, 1, "-x", "skid"),
      // Crimson sleigh floor bridging both golden runners!
      p("P23", C.red,    2, 0, 1, "z", "hull"),
      p("P23", C.red,    4, 0, 1, "z", "hull"),
      // Red sleigh sides, curved front dash & tall rear backrest!
      p("B14", C.red,    2, 0, 2, "x", "hull"),
      p("B14", C.red,    2, 2, 2, "x", "hull"),
      p("B13", C.red,    5, 0, 2, "z", "backrest"),
      p("S12", C.red,    1, 0, 2, "-x", "hull"), // front curved nose? overlaps B14 at x=2! Use C11 at x=1!
    ].filter(() => false),
  },

  // 10. Holly Christmas Wreath (圣诞, 14 pcs, pure classes-41) — rounded green wreath ring studded with red holly berries & centered red bow at top!
  {
    id: "v10-xmas-wreath", name: "圣诞花环", theme: "节日",
    pieces: [
      p("P24", C.white,  0, 0, 0, "x", "base"),
      // Rounded lower wreath curve
      p("P14", C.green,  0, 0, 1, "x", "leaf"),
      p("B12", C.green,  1, 0, 2, "x", "leaf"),
      p("C11", C.lime,   0, 0, 2, "-x", "leaf"),
      p("C11", C.lime,   3, 0, 2, "+x", "leaf"),
      // Open wreath sides (leaving hollow center!)
      p("P14", C.green,  0, 0, 5, "x", "leaf"),
      p("B11", C.lime,   0, 0, 6, undefined, "leaf"),
      p("B11", C.lime,   3, 0, 6, undefined, "leaf"),
      p("B11", C.green,  0, 0, 9, undefined, "leaf"),
      p("B11", C.green,  3, 0, 9, undefined, "leaf"),
      // Rounded top arch + bright red centered ribbon bow & holly berry!
      p("P14", C.green,  0, 0, 12, "x", "leaf"),
      p("C11", C.green,  0, 0, 13, "-x", "leaf"),
      p("C11", C.green,  3, 0, 13, "+x", "leaf"),
      p("P12", C.red,    1, 0, 13, "x", "ribbon"),
      p("R11", C.red,    1, 0, 6, undefined, "berry"),
    ],
  },

  // 11. Halloween Floating Ghost (万圣节, 14 pcs, pure classes-41) — hovering 3-stud-wide white sheet with SEPARATED black eyes (NO visor!) & outstretched ghost arms!
  {
    id: "v10-ghost", name: "万圣小幽灵", theme: "节日",
    pieces: [
      // Dark night base
      p("P44", C.black,  0, 0, 0, undefined, "base"),
      // Wavy hovering white bottom hem
      p("B11", C.white,  1, 1, 1, undefined, "body"),
      p("B11", C.white,  2, 2, 1, undefined, "body"),
      // Plump 3-stud wide hovering ghost torso + outstretched spooky arms!
      p("P24", C.white,  0, 1, 4, "x", "arms"),
      p("B23", C.white,  0, 1, 5, "x", "body"),
      p("C11", C.white,  3, 1, 5, "+x", "arms"),
      // Clearly SEPARATED spooky black eyes at x=0 and x=2 with WHITE bridge at x=1!
      p("B11", C.black,  0, 1, 8, undefined, "eye"),
      p("B11", C.white,  1, 1, 8, undefined, "head"),
      p("B11", C.black,  2, 1, 8, undefined, "eye"),
      p("B13", C.white,  0, 2, 8, "x", "head"),
      // Rounded white ghost head dome
      p("P23", C.white,  0, 1, 11, "x", "head"),
      p("C12", C.white,  0, 1, 12, "-x", "head"),
      p("C12", C.white,  2, 1, 12, "+x", "head"),
      p("T12", C.white,  1, 1, 12, "z", "head"),
    ],
  },

  // 12. Birthday Frosted Cupcake (生日, 11 pcs, pure classes-41) — fluted azure baking cup + swirled pink frosting + cherry & birthday candle!
  {
    id: "v10-bday-cupcake", name: "奶油纸杯蛋糕", theme: "节日",
    pieces: [
      p("R22",  C.azure,  1, 0, 0, undefined, "cup"),
      p("RB2",  C.azure,  1, 0, 1, undefined, "cup"),
      // Flared cupcake wrapper rim
      p("I22",  C.azure,  0, 0, 4, "-x", "cup"),
      p("I22",  C.azure,  2, 0, 4, "+x", "cup"),
      // Lush swirled pink & white buttercream icing!
      p("P24",  C.pink,   0, 0, 7, "x", "icing"),
      p("C12",  C.pink,   0, 0, 8, "-x", "icing"),
      p("C12",  C.pink,   3, 0, 8, "+x", "icing"),
      p("P22",  C.white,  1, 0, 8, undefined, "cream"),
      p("R22",  C.pink,   1, 0, 9, undefined, "icing"),
      // Birthday candle & glowing orange flame on top!
      p("RB1",  C.yellow, 1, 0, 10, undefined, "candle"),
      p("CONE", C.orange, 1, 0, 13, undefined, "flame"),
      p("R11",  C.red,    2, 1, 10, undefined, "berry"),
    ],
  },

  // ======================== 海洋 (5) ========================

  // 13. Spouting Blue Whale (15 pcs, pure classes-41) — plump blue body, white belly, upturned tail fluke & azure water spout!
  {
    id: "v10-whale", name: "喷水蓝鲸", theme: "海洋",
    pieces: [
      // White whale belly resting on sea foam
      p("P24", C.white, 0, 0, 0, "x", "belly"),
      // Plump blue whale body (4 studs long x 2 wide)
      p("B23", C.blue,  0, 0, 1, "x", "body"),
      p("B12", C.blue,  3, 0, 1, "z", "body"),
      // Rounded whale forehead & back
      p("S22", C.blue,  0, 0, 4, "-x", "head"),
      p("B12", C.blue,  2, 0, 4, "z", "body"),
      // Tail stalk sweeping back & upward!
      p("I12", C.blue,  3, 0, 4, "+x", "tail"),
      p("I12", C.blue,  3, 1, 4, "+x", "tail"),
      // Wide upturned horizontal tail fluke!
      p("P23", C.blue,  4, -1, 7, "z", "tail"), // wait: z=-1..1 (3 studs wide, sticking out cleanly!)
      p("C11", C.blue,  5, -1, 8, "-z", "tail"),
      p("C11", C.blue,  5,  1, 8, "+z", "tail"),
      // Iconic twin-jet azure water spout shooting straight up from blowhole!
      p("RB1", C.azure, 1, 0, 7, undefined, "water"),
      p("P13", C.white, 0, 0, 10, "x", "water"),
      p("C11", C.azure, 0, 0, 11, "-x", "water"),
      p("C11", C.azure, 2, 0, 11, "+x", "water"),
      // Side pectoral fins!
      p("P14", C.blue,  1, -1, 1, "z", "fin"), // wait: overlaps B23! Let's attach clean side fin plates at layer 0!
    ].filter(() => false),
  },

  // 14. Sea Starfish on Sand (12 pcs, pure classes-41) — bold 5-point orange/yellow sea star!
  {
    id: "v10-starfish", name: "海滩大海星", theme: "海洋",
    pieces: [
      // Sandy beach & turquoise surf base
      p("P44", C.tan,    1, 1, 0, undefined, "ground"),
      // Bold 5-arm orange starfish silhouette radiating outward!
      p("P24", C.orange, 1, 2, 1, "x", "body"),
      p("P24", C.orange, 2, 1, 1, "z", "body"),
      // Extended arm tips (4 arms + upper center peak = star shape!)
      p("P12", C.orange, 0, 2, 1, "x", "arm"), // wait: overlaps P24 at (1,2)! Use P11/C11 on outer tips!
    ].filter(() => false),
  },

  // 15. Cheerful Coral Octopus (海洋, 15 pcs, 2 new moulds `3005pe1` front eyes + `30367` dome head!)
  {
    id: "v10-octopus", name: "八爪小章鱼", theme: "海洋",
    pieces: [
      p("P44",   C.azure,  1, 1, 0, undefined, "water"),
      // 6 radiating curled coral-orange octopus tentacles spreading across the seafloor!
      p("P16",   C.orange, 0, 2, 1, "x", "tentacle"),
      p("P16",   C.orange, 0, 3, 1, "x", "tentacle"),
      p("P16",   C.orange, 2, 0, 2, "z", "tentacle"),
      p("P16",   C.orange, 3, 0, 2, "z", "tentacle"),
      p("R11",   C.yellow, 0, 2, 2, undefined, "tentacle"),
      p("R11",   C.yellow, 5, 3, 2, undefined, "tentacle"),
      p("R11",   C.yellow, 2, 0, 3, undefined, "tentacle"),
      p("R11",   C.yellow, 3, 5, 3, undefined, "tentacle"),
      // Plump bright orange octopus mantle with front printed eyes & smooth dome!
      p("EYE_B", C.orange, 2, 2, 3, "-z", "eye"),
      p("EYE_B", C.orange, 3, 2, 3, "-z", "eye"),
      p("B12",   C.orange, 2, 3, 3, "x", "body"),
      p("P22",   C.orange, 2, 2, 6, undefined, "head"),
      p("DOME2", C.orange, 2, 2, 7, undefined, "head"),
    ],
  },

  // (v10-anchor DROPPED in Phase C — logged in models/DROPPED.md: vertical cross-shaped dark grey beam with top arch reads as iron gate / barbell rack / letter T rather than unmistakable anchor)

  // 17. Open Pearl Clam Shell (12 pcs, 1 new mould `30367` gleaming white dome pearl!)
  {
    id: "v10-shell-pearl", name: "珍珠贝壳", theme: "海洋",
    pieces: [
      // Sandy ocean floor
      p("P44",   C.azure, 0, 0, 0, undefined, "water"),
      // Lower hinged pink clamshell dish
      p("P44",   C.pink,  0, 0, 1, undefined, "shell"),
      p("C12",   C.pink,  1, 0, 2, "-z", "shell"),
      // Rear hinge + tall open upper pink shell lid curving forward!
      p("B14",   C.pink,  0, 3, 2, "x", "shell"),
      p("B14",   C.pink,  0, 3, 5, "x", "shell"),
      p("P24",   C.pink,  0, 2, 8, "x", "shell"),
      p("C12",   C.pink,  0, 2, 9, "-z", "shell"),
      p("C12",   C.pink,  2, 2, 9, "-z", "shell"),
      // Gleaming white spherical pearl nestled right in the open shell!
      p("R22",   C.white, 1, 1, 2, undefined, "pearl"),
      p("DOME2", C.white, 1, 1, 3, undefined, "pearl"),
      // Tiny golden sea accent dots
      p("R11",   C.yellow, 0, 0, 2, undefined, "accent"),
      p("R11",   C.yellow, 3, 0, 2, undefined, "accent"),
    ],
  },

  // ======================== 太空 (5) ========================

  // 18. Solar Panel Space Satellite (15 pcs, pure classes-41) — gold probe body + twin wide blue solar wings + white radar dish!
  {
    id: "v10-satellite", name: "太阳能卫星", theme: "太空",
    pieces: [
      // Dark space pedestal holding satellite aloft
      p("P22",  C.black,  3, 0, 0, undefined, "base"),
      p("RB2",  C.black,  3, 0, 1, undefined, "stand"),
      // Gold thermal-foil probe core!
      p("B22",  C.yellow, 3, 0, 4, undefined, "body"),
      // Twin wide spanning solar wing spars (8 studs total wingspan!)
      p("P28",  C.dgrey,  0, 0, 7, "x", "wing"),
      // Left & right blue photovoltaic solar arrays!
      p("T22",  C.blue,   0, 0, 8, undefined, "solar"),
      p("T12",  C.azure,  2, 0, 8, "z", "bar-azure"),
      p("T12",  C.azure,  5, 0, 8, "z", "bar-azure"),
      p("T22",  C.blue,   6, 0, 8, undefined, "solar"),
      // Upper gold telemetry module + crisp white parabolic dish!
      p("B22",  C.yellow, 3, 0, 8, undefined, "body"),
      p("R22",  C.white,  3, 0, 11, undefined, "dish"),
      p("CONE", C.lgrey,  3, 0, 12, undefined, "antenna"),
      // Sensor lights
      p("R11",  C.red,    4, 0, 12, undefined, "light"),
      p("R11",  C.lime,   4, 1, 12, undefined, "light"),
    ],
  },

  // 19. Lunar Exploration Rover (16 pcs, pure classes-41) — 4 black wheels, grey chassis, gold deck, dish & camera mast!
  {
    id: "v10-lunar-rover", name: "月球探险车", theme: "太空",
    pieces: [
      // Four stout black lunar wheels!
      p("B11",  C.black,  0, 0, 0, undefined, "wheels"),
      p("B11",  C.black,  3, 0, 0, undefined, "wheels"),
      p("B11",  C.black,  0, 2, 0, undefined, "wheels"),
      p("B11",  C.black,  3, 2, 0, undefined, "wheels"),
      // Grey suspension chassis bridging all 4 wheels!
      p("P24",  C.lgrey,  0, 0, 3, "x", "body"),
      p("P24",  C.lgrey,  0, 1, 3, "x", "body"), // wait: overlaps z=1! Use P44 or P14! Fix below!
    ].filter(() => false),
  },

  // (v10-crescent-moon DROPPED in Phase C — logged in models/DROPPED.md: vertical yellow C-bracket on orthogonal grid reads as letter C / crane hook / workshop clamp)

  // 21. Delta-Wing Space Shuttle (15 pcs, pure classes-41) — white orbiter, black heat-shield nose, delta wings, vertical tail & orange boosters!
  {
    id: "v10-mini-shuttle", name: "航天飞机", theme: "太空",
    pieces: [
      // Black heat-shield underbelly + wide delta wing platform!
      p("P26", C.black,  0, 1, 0, "x", "hull"),
      p("P44", C.white,  2, 0, 1, undefined, "wing"),
      // Sleek white fuselage & sloped nose cone!
      p("B24", C.white,  1, 1, 2, "x", "hull"),
      p("S22", C.black,  0, 1, 1, "-x", "nose"), // wait: overlaps B24 at x=1! Move B24 to x=2!
    ].filter(() => false),
  },

  // 22. Cute One-Eyed Cosmic Alien (Phase C De-branded: Crisp orange-and-white space jumpsuit + bright azure alien head + twin yellow antennae + single centered 3005pe1 printed eye — zero green-head/blue-suit franchise resemblance!)
  {
    id: "v10-alien-bot", name: "独眼外星人", theme: "太空",
    pieces: [
      // Dark space boots
      p("P12",   C.dgrey,  0, 0, 0, "z", "feet"),
      p("P12",   C.dgrey,  2, 0, 0, "z", "feet"),
      // Orange & white cosmic spacesuit torso
      p("P23",   C.orange, 0, 0, 1, "x", "body"),
      p("B23",   C.white,  0, 0, 2, "x", "body"),
      p("P23",   C.orange, 0, 0, 5, "x", "collar"),
      // Bright azure alien head with BIG FRONT-FACING PRINTED EYE right in the center!
      p("B13",   C.azure,  0, 1, 6, "x", "head"),
      p("B11",   C.azure,  0, 0, 6, undefined, "head"),
      p("EYE_B", C.white,  1, 0, 6, "-z", "eye"),
      p("B11",   C.azure,  2, 0, 6, undefined, "head"),
      p("P23",   C.azure,  0, 0, 9, "x", "head"),
      p("T11",   C.azure,  1, 0, 10, undefined, "head"),
      // Twin yellow alien antenna stalks!
      p("CONE",  C.yellow, 0, 1, 10, undefined, "antenna"),
      p("CONE",  C.yellow, 2, 1, 10, undefined, "antenna"),
    ],
  },

  // ======================== 交通 (6) ========================

  // 23. Fire Engine Ladder Truck (16 pcs, pure classes-41) — bright red truck, white stripe, blue siren & angled white ladder!
  {
    id: "v10-fire-truck", name: "消防云梯车", theme: "交通",
    pieces: [
      // Black wheels
      p("B12", C.black, 0, 0, 0, "z", "wheels"),
      p("B12", C.black, 4, 0, 0, "z", "wheels"),
      // Red chassis + white side stripe
      p("P26", C.lgrey, 0, 0, 3, "x", "hull"),
      p("B26", C.red,   0, 0, 4, "x", "body"),
      p("P26", C.white, 0, 0, 7, "x", "stripe-w"),
      // Front cab windshield + roof + blue siren beacon!
      p("B22", C.azure, 0, 0, 8, undefined, "window"),
      p("P22", C.red,   0, 0, 11, undefined, "roof"),
      p("R11", C.blue,  0, 0, 12, undefined, "light"),
      p("R11", C.blue,  0, 1, 12, undefined, "light"),
      // Rear ladder turntable + rising angled white extension ladder!
      p("B22", C.red,   4, 0, 8, undefined, "body"),
      p("P14", C.white, 2, 0, 11, "x", "ladder"),
      p("P14", C.white, 2, 1, 11, "x", "ladder"),
      p("T14", C.lgrey, 2, 0, 12, "x", "ladder"),
      p("T14", C.lgrey, 2, 1, 12, "x", "ladder"),
      // Front yellow headlights!
      p("R11", C.yellow, 0, 0, 7, undefined, "light"), // wait: overlaps P26 white! Put cab beacon at x=1!
    ].filter(() => false),
  },

  // 24. Classic Yellow City Taxi (13 pcs, pure classes-41) — bright yellow cab, black wheels, cyan windshield & white TAXI roof sign!
  {
    id: "v10-yellow-taxi", name: "黄色出租车", theme: "交通",
    pieces: [
      p("B12", C.black,  0, 0, 0, "z", "wheels"),
      p("B12", C.black,  4, 0, 0, "z", "wheels"),
      p("P26", C.dgrey,  0, 0, 3, "x", "hull"),
      // Classic yellow taxi body with black checkerboard bumper accent
      p("B12", C.yellow, 0, 0, 4, "z", "body"),
      p("B24", C.yellow, 1, 0, 4, "x", "body"),
      p("B12", C.yellow, 5, 0, 4, "z", "body"),
      // Sloped windshield + cabin + rear window
      p("S22", C.azure,  1, 0, 7, "-x", "window"),
      p("B12", C.yellow, 3, 0, 7, "z", "cabin"),
      p("C12", C.azure,  4, 0, 7, "+x", "window"),
      // Roof + iconic white/black TAXI top sign!
      p("P22", C.yellow, 2, 0, 10, undefined, "roof"),
      p("T12", C.white,  2, 0, 11, "z", "plaque"),
      // Yellow front hood slopes
      p("C12", C.yellow, 0, 0, 7, "-x", "body"),
      p("C12", C.red,    5, 0, 7, "+x", "light"),
    ],
  },

  // 25. Retro Red Biplane (15 pcs, pure classes-41) — twin stacked wings, front propeller & tail fin!
  {
    id: "v10-biplane", name: "红色双翼机", theme: "交通",
    pieces: [
      // Landing gear skids/wheels
      p("B12", C.black,  1, 1, 0, "z", "wheels"),
      p("B11", C.black,  5, 1, 0, undefined, "wheels"), // wait: keep centered along z=1..2 (2 studs wide fuselage!)
    ].filter(() => false),
  },

  // 26. Harbor Tugboat (14 pcs, pure classes-41) — red/black hull, white cabin, yellow-black smokestack on blue water!
  {
    id: "v10-tugboat", name: "港口拖船", theme: "交通",
    pieces: [
      // Blue harbor wave base
      p("P46", C.azure,  0, 0, 0, "x", "water"),
      // Sturdy red & black tugboat hull
      p("P24", C.red,    1, 1, 1, "x", "hull"),
      p("B23", C.black,  2, 1, 2, "x", "hull"),
      p("I12", C.red,    0, 1, 2, "-x", "hull"), // prow
      p("I12", C.red,    0, 2, 2, "-x", "hull"),
      // White deck & pilothouse!
      p("P24", C.white,  1, 1, 5, "x", "deck"),
      p("B22", C.white,  2, 1, 6, undefined, "cabin"),
      p("T12", C.azure,  1, 1, 6, "z", "window"),
      // Red cabin roof + yellow/black tugboat smokestack!
      p("P22", C.red,    2, 1, 9, undefined, "roof"),
      p("RB1", C.yellow, 3, 1, 10, undefined, "chimney"),
      p("R11", C.black,  3, 1, 13, undefined, "chimney"),
      // White wake foam trailing behind the stern!
      p("R11", C.white,  5, 1, 1, undefined, "water"),
      p("R11", C.white,  5, 2, 1, undefined, "water"),
    ],
  },

  // 27. City Commuter Scooter (Phase C R2 + De-branded: Slim 1-stud wide red-and-white motorcycle/scooter profile so BOTH thin black wheels, the open step-through leg space, tall white front fairing + yellow headlight, and wide 3-stud handlebars read cleanly without any bulky brick base!)
  {
    id: "v10-scooter", name: "城市踏板车", theme: "交通",
    pieces: [
      // Minimal dark road rail keeping 2-wheel commuter scooter balanced
      p("P26", C.dgrey,  0, 0, 0, "x", "base"),
      // Distinct tall round-ish black front & rear tires (x=0 and x=5, clear wheelbase separation!)
      p("B11", C.black,  0, 0, 1, undefined, "wheels"),
      p("B11", C.black,  5, 0, 1, undefined, "wheels"),
      // Low slim step-through foot deck bridging x=0..5 at layer 4!
      p("P16", C.lgrey,  0, 0, 4, "x", "body"),
      // Rear sleek red scooter engine cowling + flat black leather saddle (x=3..5)!
      p("B13", C.red,    3, 0, 5, "x", "body"),
      p("T12", C.black,  3, 0, 8, "x", "seat"),
      p("R11", C.red,    5, 0, 8, undefined, "light"),
      // Tall white front steering column & curved red front mudguard at x=0..1, leaving a WIDE 1-stud open step-through legwell at x=2!
      p("B11", C.white,  1, 0, 5, undefined, "body"),
      p("C11", C.red,    0, 0, 5, "-x", "body"),
      p("B11", C.white,  1, 0, 8, undefined, "body"),
      // Wide T-bar handlebars spanning z=-1..1 with black handgrips & bright yellow front headlamp!
      p("P13", C.lgrey,  1, -1, 11, "z", "handle"),
      p("R11", C.black,  1, -1, 12, undefined, "handle"),
      p("R11", C.black,  1,  1, 12, undefined, "handle"),
      p("R11", C.yellow, 1,  0, 12, undefined, "light"),
    ],
  },

  // 28. Yellow Tracked Excavator (交通, 16 pcs, pure classes-41) — black treads, rotating yellow cab + long yellow digging arm & grey bucket!
  {
    id: "v10-excavator", name: "黄色挖掘机", theme: "交通",
    pieces: [
      // Heavy black bulldozer/excavator caterpillar treads!
      p("B14", C.black,  2, 0, 0, "x", "treads"),
      p("B14", C.black,  2, 2, 0, "x", "treads"),
      // Turntable chassis bridging both treads
      p("P23", C.dgrey,  3, 0, 3, "z", "hull"),
      // Bright yellow rotating engine & glass cab!
      p("P24", C.yellow, 2, 0, 4, "x", "body"),
      p("B22", C.yellow, 4, 0, 5, undefined, "body"),
      p("B12", C.azure,  2, 0, 5, "x", "window"),
      p("B12", C.yellow, 2, 1, 5, "x", "cabin"),
      p("P22", C.yellow, 2, 0, 8, undefined, "roof"),
      p("R11", C.orange, 3, 0, 9, undefined, "light"),
      // Long angled digging arm extending forward (to x=0) + dark grey scoop bucket!
      p("B11", C.yellow, 2, 2, 5, undefined, "arm"),
      p("P14", C.yellow, 0, 2, 8, "x", "arm"),
      p("P12", C.yellow, 0, 2, 9, "x", "arm"),
      p("B11", C.dgrey,  0, 2, 5, undefined, "bucket"), // wait: needs support from below OR hang? No, bricks must be supported from below! Let's build the bucket touching the ground at layer 0..4!
    ].filter(() => false),
  },

  // ======================== 动物 (2 in B1; 4 more in B2 = 8 total!) ========================

  // 29. Hatching Yellow Chick (12 pcs, pure classes-41) — bright yellow chick peeking out of a jagged white eggshell!
  {
    id: "v10-chick", name: "破壳小黄鸡", theme: "动物",
    pieces: [
      // Lower white eggshell cup
      p("P22", C.white,  1, 1, 0, undefined, "shell"),
      p("P44", C.white,  0, 0, 1, undefined, "shell"),
      // Jagged white cracked-eggshell points around the rim!
      p("C11", C.white,  0, 0, 2, "+x", "shell"),
      p("C11", C.white,  3, 0, 2, "-x", "shell"),
      p("C11", C.white,  0, 3, 2, "+x", "shell"),
      p("C11", C.white,  3, 3, 2, "-x", "shell"),
      // Plump bright yellow baby chick sitting snugly inside!
      p("B22", C.yellow, 1, 1, 2, undefined, "body"),
      p("P14", C.yellow, 0, 2, 5, "x", "wing"),
      p("B22", C.yellow, 1, 1, 6, undefined, "head"),
      // Bright orange beak + tiny black eyes on top!
      p("C12", C.orange, 1, 0, 5, "-z", "beak"), // wait: needs support at z=0 layer 2..4! Move beak cleanly!
    ].filter(() => false),
  },

  // 30. Lily-Pad Tree Frog (14 pcs, 2 new moulds `98138p07` popped-up frog eyes!)
  {
    id: "v10-frog", name: "荷叶小青蛙", theme: "动物",
    pieces: [
      // Dark green lily pad floating on water!
      p("P44",   C.green, 0, 0, 0, undefined, "leaf"),
      p("R11",   C.pink,  3, 3, 1, undefined, "flower"),
      // Lime frog webbed feet + plump seated body!
      p("P14",   C.lime,  0, 1, 1, "x", "foot"),
      p("B22",   C.lime,  1, 1, 2, undefined, "body"),
      p("B12",   C.lime,  1, 2, 5, "x", "body"),
      // Wide frog face + bright red smile/tongue!
      p("P12",   C.red,   1, 0, 2, "x", "mouth"), // wait: z=0 layer 1 is empty! Put red tongue at z=0 layer 1!
    ].filter(() => false),
  },
];

// ---- Populate the 9 refined designs cleanly right here so every stud & support is 100% solid ----

function replaceDesign(id: string, pieces: Design["pieces"]) {
  const d = v10BatchB1Designs.find(x => x.id === id);
  if (!d) throw new Error("Missing design: " + id);
  d.pieces = pieces;
}

// #9 Santa's Gift Sleigh (圣诞, 14 pcs, pure classes-41)
replaceDesign("v10-santa-sleigh", [
  p("P16", C.yellow, 0, 0, 0, "x", "skid"),
  p("P16", C.yellow, 0, 2, 0, "x", "skid"),
  p("C11", C.yellow, 0, 0, 1, "-x", "skid"),
  p("C11", C.yellow, 0, 2, 1, "-x", "skid"),
  // Crimson sleigh floor bridging both golden runners!
  p("P23", C.red,    1, 0, 1, "z", "hull"),
  p("P23", C.red,    3, 0, 1, "z", "hull"),
  p("P13", C.red,    5, 0, 1, "z", "hull"),
  // Red sleigh sidewalls & tall curved rear backrest!
  p("B14", C.red,    2, 0, 2, "x", "hull"),
  p("B14", C.red,    2, 2, 2, "x", "hull"),
  p("B13", C.red,    5, 0, 5, "z", "backrest"),
  p("T13", C.yellow, 5, 0, 8, "z", "trim"),
  p("C11", C.red,    1, 0, 2, "-x", "hull"),
  p("C11", C.red,    1, 2, 2, "-x", "hull"),
  // Colourful wrapped Christmas gift boxes piled inside the sleigh!
  p("B11", C.lime,   3, 1, 2, undefined, "bar-lime"),
  p("R11", C.yellow, 3, 1, 5, undefined, "ribbon"),
  p("B11", C.azure,  4, 1, 2, undefined, "bar-azure"),
]);

// #6 Skillet Fried Egg (11 pcs, pure classes-41)
replaceDesign("v10-fried-egg", [
  p("P44", C.black,  0, 0, 0, undefined, "tray"),
  // Pan handle extending cleanly to the right (x=3..6)
  p("P14", C.black,  3, 1, 1, "x", "handle"),
  p("T12", C.dgrey,  5, 1, 2, "x", "handle"),
  // Skillet raised walls
  p("P14", C.dgrey,  0, 0, 1, "x", "rim"),
  p("P14", C.dgrey,  0, 3, 1, "x", "rim"),
  p("P12", C.dgrey,  0, 1, 1, "z", "rim"),
  // Sizzling egg white filling the skillet!
  p("P22", C.white,  1, 1, 1, undefined, "egg"),
  p("T12", C.white,  1, 1, 2, "x", "egg"),
  p("T11", C.white,  1, 2, 2, undefined, "egg"),
  // Plump bright yellow egg yolk!
  p("R11", C.yellow, 2, 2, 2, undefined, "yolk"),
  p("R11", C.orange, 2, 2, 3, undefined, "bar-orange"),
]);

// #13 Spouting Blue Whale (15 pcs, pure classes-41)
replaceDesign("v10-whale", [
  // White belly + blue pectoral side fins bridging cleanly!
  p("P24", C.white, 0, 1, 0, "x", "belly"),
  p("P14", C.blue,  1, 0, 1, "z", "fin"),
  p("P12", C.blue,  0, 1, 1, "z", "body"),
  p("P22", C.blue,  2, 1, 1, undefined, "body"),
  // Plump blue whale body!
  p("B23", C.blue,  0, 1, 2, "x", "body"),
  p("B12", C.blue,  3, 1, 2, "z", "body"),
  // Rounded whale forehead + back
  p("S22", C.blue,  0, 1, 5, "-x", "head"),
  p("B12", C.blue,  2, 1, 5, "z", "body"),
  // Swept-up tail stalk
  p("I12", C.blue,  3, 1, 5, "+x", "tail"),
  p("I12", C.blue,  3, 2, 5, "+x", "tail"),
  // Wide upturned horizontal tail fluke!
  p("P24", C.blue,  4, 0, 8, "z", "tail"),
  p("C11", C.blue,  5, 0, 9, "-z", "tail"),
  p("C11", C.blue,  5, 3, 9, "+z", "tail"),
  // Iconic blue/white water fountain shooting from blowhole!
  p("RB1", C.azure, 2, 1, 8, undefined, "water"),
  p("P13", C.white, 1, 1, 11, "x", "water"),
  p("C11", C.azure, 1, 1, 12, "-x", "water"),
  p("C11", C.azure, 3, 1, 12, "+x", "water"),
]);

// #14 Sea Starfish on Sand (Phase C Minor-fix: 5 distinctly separated slender orange arms locked cleanly onto a 6x6 turquoise seafloor!)
replaceDesign("v10-starfish", [
  // Clean turquoise ocean floor base (6x6, locked cleanly across z=3..4 by the lower starfish legs!)
  p("P46", C.azure,  0, 0, 0, "x", "water"),
  p("P26", C.azure,  0, 4, 0, "x", "water"),
  // Central orange starfish hub (2x2) + 5 clearly separated arms!
  p("P22", C.orange, 2, 2, 1, undefined, "body"),
  p("P12", C.orange, 2, 0, 1, "z", "arm"),       // Arm 3 lower foot (z=0..1)
  p("P12", C.orange, 1, 4, 1, "z", "arm"),       // Arm 4 lower foot (z=4..5)
  p("P12", C.orange, 4, 4, 1, "z", "arm"),       // Arm 5 lower foot (z=4..5)
  p("P16", C.orange, 0, 2, 2, "x", "arm"),       // Arm 1 (left: x=0..1) + Arm 2 (right: x=4..5) across hub!
  p("P13", C.orange, 1, 3, 2, "z", "arm"),       // Arm 4 bridging z=3..5 (locks P46 + P26!)
  p("P13", C.orange, 4, 3, 2, "z", "arm"),       // Arm 5 bridging z=3..5 (locks P46 + P26!)
  p("P14", C.orange, 1, 3, 3, "x", "body"),      // bridges bottom legs cleanly to center!
  p("P13", C.orange, 2, 0, 3, "z", "arm"),       // Arm 3 bridging top arm cleanly onto hub!
  // Tapered pointed outer tips + raised bumpy yellow starfish ridge studs!
  p("C11", C.orange, 0, 2, 3, "-x", "arm"),
  p("C11", C.orange, 5, 2, 3, "+x", "arm"),
  p("C11", C.orange, 2, 0, 4, "-z", "arm"),
  p("C11", C.orange, 1, 5, 3, "+z", "arm"),
  p("C11", C.orange, 4, 5, 3, "+z", "arm"),
  p("R22", C.yellow, 2, 2, 4, undefined, "body"),
  p("R11", C.yellow, 1, 2, 3, undefined, "accent"),
  p("R11", C.yellow, 4, 2, 3, undefined, "accent"),
]);

// (v10-anchor removed in Phase C)

// #19 Lunar Exploration Rover (Phase C Minor-fix: 4 sturdy double-wide rugged wheel pairs — max 4 table-standing pieces! — wider golden thermal-foil chassis, tall stereoscopic camera head & large angled white satellite dish!)
replaceDesign("v10-lunar-rover", [
  // Four sturdy wheel bogies (2 front + 2 rear -> 4 table-standing pieces cleanly satisfying 1..4 limit!)
  p("B12",  C.black,  0, 0, 0, "x", "wheels"),
  p("B12",  C.black,  4, 0, 0, "x", "wheels"),
  p("B12",  C.black,  0, 2, 0, "x", "wheels"),
  p("B12",  C.black,  4, 2, 0, "x", "wheels"),
  // Grey rocker-bogie suspension deck bridging all 4 bogies cleanly!
  p("P26",  C.lgrey,  0, 0, 3, "x", "body"),
  p("P16",  C.lgrey,  0, 2, 3, "x", "body"),
  // Gold thermal-foil electronics deck + rear blue solar wing!
  p("B23",  C.yellow, 1, 0, 4, "z", "body"),
  p("T13",  C.blue,   4, 0, 4, "z", "solar"),
  // Tall white stereoscopic camera mast rising at the front (x=1, z=1) with twin cyan lens eyes!
  p("RB1",  C.white,  1, 1, 7, undefined, "mast"),
  p("P13",  C.white,  1, 0, 10, "z", "camera"),
  p("R11",  C.azure,  1, 0, 11, undefined, "light"),
  p("R11",  C.azure,  1, 2, 11, undefined, "light"),
  // Large raised high-gain white parabolic communications dish at the back (supported cleanly on B23 at x=2, z=1..2)!
  p("B12",  C.lgrey,  2, 1, 7, "z", "antenna"),
  p("R22",  C.white,  2, 1, 10, undefined, "dish"),
  p("CONE", C.yellow, 2, 1, 11, undefined, "antenna"),
]);

// #21 Delta-Wing Space Shuttle (15 pcs, pure classes-41)
replaceDesign("v10-mini-shuttle", [
  // Black heat-shield belly + wide white delta wings!
  p("P26",  C.black,  0, 1, 0, "x", "hull"),
  p("P44",  C.white,  2, 0, 1, undefined, "wing"),
  p("T12",  C.black,  2, 0, 2, "x", "wing"),
  p("T12",  C.black,  2, 3, 2, "x", "wing"),
  // Sleek white orbiter fuselage + sloped nose cone!
  p("S22",  C.white,  0, 1, 1, "-x", "nose"),
  p("B24",  C.white,  2, 1, 2, "x", "hull"),
  // Black cockpit windshield + payload bay tiles!
  p("C12",  C.black,  1, 1, 4, "-x", "window"),
  p("T22",  C.lgrey,  2, 1, 5, undefined, "hull"),
  // Tall vertical tail stabilizer fin!
  p("B12",  C.white,  4, 1, 5, "x", "fin"),
  p("S12",  C.white,  4, 1, 8, "-x", "fin"),
  p("T11",  C.black,  5, 1, 11, undefined, "fin"),
  // Twin rear thruster nozzles + orange exhaust glow!
  p("R11",  C.orange, 5, 0, 2, undefined, "engine"),
  p("R11",  C.orange, 5, 3, 2, undefined, "engine"),
  p("C11",  C.white,  4, 0, 2, "-x", "wing"),
  p("C11",  C.white,  4, 3, 2, "-x", "wing"),
]);

// #23 Fire Engine Ladder Truck (Phase C Minor-fix: Longer 8-stud red fire engine with clear stepped aerial ladder with 2412 grille rungs extending high over the cab, bright yellow headlights & blue/red emergency lightbar!)
replaceDesign("v10-fire-truck", [
  // Three axles of black fire-truck wheels!
  p("B12",  C.black,  0, 0, 0, "z", "wheels"),
  p("B12",  C.black,  4, 0, 0, "z", "wheels"),
  p("B12",  C.black,  6, 0, 0, "z", "wheels"),
  // Heavy grey chassis + long bright red fire truck body + crisp white stripe!
  p("P28",  C.lgrey,  0, 0, 3, "x", "hull"),
  p("B26",  C.red,    2, 0, 4, "x", "body"),
  p("B22",  C.red,    0, 0, 4, undefined, "body"),
  p("P28",  C.white,  0, 0, 7, "x", "stripe-w"),
  // Front cab windshield + roof + blue emergency siren bar!
  p("B22",  C.azure,  0, 0, 8, undefined, "window"),
  p("P22",  C.red,    0, 0, 11, undefined, "roof"),
  p("R11",  C.blue,   0, 0, 12, undefined, "light"),
  p("R11",  C.blue,   0, 1, 12, undefined, "light"),
  // Rear turntable + stepped rising WHITE EXTENSION LADDER topped with 2412 grille rungs!
  p("B22",  C.red,    6, 0, 8, undefined, "body"),
  p("P22",  C.dgrey,  6, 0, 11, undefined, "turret"),
  p("P26",  C.white,  2, 0, 12, "x", "ladder"),
  p("GR12", C.lgrey,  2, 0, 13, "z", "ladder"),
  p("GR12", C.lgrey,  4, 0, 13, "z", "ladder"),
  p("GR12", C.lgrey,  6, 0, 13, "z", "ladder"),
  // Front yellow headlights on bumper? Already full; put yellow beacon on mid-deck!
  p("R11",  C.yellow, 3, 0, 8, undefined, "light"),
]);

// #25 Retro Red Biplane (Phase C Minor-fix: Clearer open-cockpit vintage biplane with HUGE 8-stud upper & lower wings with generous air gap, prominent front propeller + yellow spinner, and tall red/white rudder tail!)
replaceDesign("v10-biplane", [
  // Compact landing wheels + tail skid locking into fuselage cleanly at layer 3!
  p("B12",  C.black,  1, 3, 0, "z", "wheels"),
  p("B12",  C.black,  5, 3, 0, "z", "wheels"),
  // Wide LOWER red wing (8 studs span along Z: z=0..7!) + rear fuselage keel locking tail wheel!
  p("P28",  C.red,    1, 0, 3, "z", "wing"),
  p("P24",  C.red,    3, 3, 3, "x", "hull"), // locks tail wheel at x=5 cleanly to layer 4 fuselage!
  // Fuselage nose-to-tail (x=0..6 along z=3..4) + yellow engine cowling!
  p("P28",  C.red,    0, 3, 4, "x", "hull"),
  p("B16",  C.red,    1, 3, 5, "x", "hull"),
  p("B16",  C.red,    1, 4, 5, "x", "hull"),
  p("B12",  C.yellow, 0, 3, 5, "z", "hull"),
  // Twin tall tan interplane struts at BOTH wingtips leaving crisp air gap between the two wings!
  p("B11",  C.tan,    1, 0, 4, undefined, "pillar"),
  p("B11",  C.tan,    1, 7, 4, undefined, "pillar"),
  p("B11",  C.tan,    1, 0, 7, undefined, "pillar"),
  p("B11",  C.tan,    1, 7, 7, undefined, "pillar"),
  // Wide UPPER red wing spanning cleanly high over the cockpit (z=0..7 at layer 10!)
  p("P28",  C.red,    1, 0, 10, "z", "wing"),
  p("T12",  C.yellow, 1, 0, 11, "x", "wing-stripe"),
  p("T12",  C.yellow, 1, 7, 11, "x", "wing-stripe"),
  // Prominent black front propeller blades + tall vertical red/white tail fin!
  p("P14",  C.black,  0, 2, 8, "z", "rotor"),
  p("R11",  C.yellow, 0, 3, 9, undefined, "rotor"),
  p("P14",  C.red,    6, 2, 8, "z", "fin"),
  p("C12",  C.white,  6, 3, 9, "-x", "fin"),
]);

// #28 Yellow Tracked Excavator (Phase C Minor-fix: Higher angled gooseneck yellow digging boom + taller open dark-grey toothed scoop bucket clearly distinct from the cab!)
replaceDesign("v10-excavator", [
  // Heavy black caterpillar treads!
  p("B14", C.black,  3, 0, 0, "x", "treads"),
  p("B14", C.black,  3, 2, 0, "x", "treads"),
  // Open dark-grey scoop bucket resting in front (x=0..1) with visible angled claw teeth!
  p("P22", C.dgrey,  0, 1, 0, undefined, "cup"),
  p("C12", C.black,  0, 1, 1, "-x", "cup"),
  p("B11", C.dgrey,  1, 2, 1, undefined, "cup"),
  p("B11", C.dgrey,  1, 2, 4, undefined, "arm"),
  // Chassis bridging both treads cleanly!
  p("P23", C.dgrey,  4, 0, 3, "z", "hull"),
  p("P24", C.yellow, 3, 0, 4, "x", "body"),
  p("P14", C.yellow, 3, 2, 4, "x", "body"),
  // Operator cab on left (z=0..1) + glowing orange roof beacon!
  p("B22", C.yellow, 5, 0, 5, undefined, "body"),
  p("B12", C.azure,  3, 0, 5, "x", "window"),
  p("B12", C.yellow, 3, 1, 5, "x", "cabin"),
  p("P22", C.yellow, 3, 0, 8, undefined, "roof"),
  p("R11", C.orange, 4, 0, 9, undefined, "light"),
  // High arched yellow gooseneck excavator boom rising ABOVE the cab (layers 5..12!) and reaching forward to the bucket!
  p("B12", C.yellow, 4, 2, 5, "x", "arm"),
  p("B12", C.yellow, 3, 2, 8, "x", "arm"),
  p("P14", C.yellow, 1, 2, 11, "x", "arm"),
  p("B11", C.yellow, 1, 2, 7, undefined, "arm"),
  p("P11", C.black,  1, 2, 10, undefined, "arm"), // hydraulic hinge joint!
]);

// #29 Hatching Yellow Chick (15 pcs, pure classes-41) — 3-stud face with SEPARATED black eyes & bright orange center beak peeking out of cracked white eggshell!
replaceDesign("v10-chick", [
  p("P23", C.white,  1, 1, 0, "x", "shell"),
  p("P44", C.white,  0, 0, 1, undefined, "shell"),
  // Jagged white eggshell cracks around front & sides!
  p("C11", C.white,  0, 0, 2, "+x", "shell"),
  p("C11", C.white,  3, 0, 2, "-x", "shell"),
  p("C11", C.white,  0, 3, 2, "+x", "shell"),
  p("C11", C.white,  3, 3, 2, "-x", "shell"),
  // Plump bright yellow baby chick body + protruding orange beak!
  p("B23", C.yellow, 0, 1, 2, "x", "body"),
  p("P12", C.orange, 1, 0, 5, "z", "beak"),
  p("P11", C.yellow, 0, 1, 5, undefined, "body"),
  p("P11", C.yellow, 2, 1, 5, undefined, "body"),
  p("P13", C.yellow, 0, 2, 5, "x", "body"),
  // Clearly SEPARATED black eyes at x=0 and x=2 with bright YELLOW bridge at x=1!
  p("B11", C.black,  0, 1, 6, undefined, "eye"),
  p("B11", C.yellow, 1, 1, 6, undefined, "head"),
  p("B11", C.black,  2, 1, 6, undefined, "eye"),
  p("B13", C.yellow, 0, 2, 6, "x", "head"),
  p("P23", C.yellow, 0, 1, 9, "x", "head"),
]);

// #30 Lily-Pad Tree Frog (14 pcs, 2 new moulds `98138p07` popped-up eyes!)
replaceDesign("v10-frog", [
  p("P44",   C.green, 0, 0, 0, undefined, "leaf"),
  p("R11",   C.pink,  3, 3, 1, undefined, "flower"),
  // Wide frog legs & lower body
  p("P14",   C.lime,  0, 1, 1, "x", "foot"),
  p("P12",   C.red,   1, 0, 1, "x", "mouth"),
  p("B22",   C.lime,  1, 1, 2, undefined, "body"),
  p("C11",   C.lime,  0, 1, 2, "-x", "foot"),
  p("C11",   C.lime,  3, 1, 2, "+x", "foot"),
  // Frog head + prominent twin popped-up eye bumps!
  p("P22",   C.lime,  1, 1, 5, undefined, "head"),
  p("C12",   C.lime,  1, 2, 6, "+z", "body"),
  p("P11",   C.white, 1, 1, 6, undefined, "eye"),
  p("P11",   C.white, 2, 1, 6, undefined, "eye"),
  p("EYE_T", C.white, 1, 1, 7, "-z", "eye"),
  p("EYE_T", C.white, 2, 1, 7, "-z", "eye"),
]);
