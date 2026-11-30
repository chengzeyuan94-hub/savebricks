// Series F Phase B — Batch B2: 28 distinct creative small builds across
// 动物(4), 乐器(4), 运动(4), 日常用品/玩具(8), 植物/建筑/奇幻(8).
// Every model is <= 30 pieces, studs-up, integer-grid, balanced on table.
import { C, p, type Design } from "../src/lib";

export const v10BatchB2Designs: Design[] = [
  // ======================== 动物 (4 more -> 8 total!) ========================

  // 1. Red Forest Fox (21 pcs, 2 new moulds `3005pe1` front eyes) — vivid orange-red woodland fox with white chest, big fluffy white-tipped tail & black-tipped ears!
  {
    id: "v10-fox", name: "森林小红狐", theme: "动物",
    pieces: [
      p("P13",   C.black,  0, 0, 0, "z", "foot"),
      p("P13",   C.black,  2, 0, 0, "z", "foot"),
      p("P12",   C.orange, 1, 1, 0, "z", "body"),
      p("P23",   C.orange, 0, 1, 1, "x", "body"),
      // Orange coat + crisp white chest + big sweeping bushy fox tail with white tip!
      p("B11",   C.orange, 0, 1, 2, undefined, "body"),
      p("B11",   C.white,  1, 1, 2, undefined, "belly"),
      p("B11",   C.orange, 2, 1, 2, undefined, "body"),
      p("B13",   C.orange, 0, 2, 2, "x", "body"),
      p("P11",   C.orange, 0, 2, 5, undefined, "body"),
      p("P11",   C.orange, 2, 2, 5, undefined, "body"),
      p("P13",   C.orange, 1, 2, 5, "z", "tail"),
      p("B12",   C.orange, 1, 3, 6, "z", "tail"),
      p("C11",   C.white,  1, 4, 9, "+z", "tail-tip"),
      // Long pointed white fox snout + black nose + bright orange printed eyes!
      p("P13",   C.white,  0, 1, 5, "x", "muzzle"),
      p("P12",   C.white,  1, 0, 6, "z", "muzzle"),
      p("T11",   C.black,  1, 0, 7, undefined, "nose"),
      p("EYE_B", C.orange, 0, 1, 6, "-z", "eye"),
      p("B11",   C.white,  1, 1, 7, undefined, "muzzle"),
      p("EYE_B", C.orange, 2, 1, 6, "-z", "eye"),
      p("B13",   C.orange, 0, 2, 6, "x", "head"),
      // Tall sharp black-tipped fox ears!
      p("C11",   C.black,  0, 1, 9, "+x", "ear-tip"),
      p("C11",   C.black,  2, 1, 9, "-x", "ear-tip"),
    ],
  },

  // 2. Woodland Spotted Owl (16 pcs, 2 new moulds `3005pe1` big front-facing owl eyes!) — plump brown owl on green branch with tan belly, orange beak & tufted ears!
  {
    id: "v10-owl", name: "猫头鹰站枝", theme: "动物",
    pieces: [
      p("P26",   C.green,  0, 0, 0, "x", "branch"),
      // Orange owl talons gripping the tree branch!
      p("P12",   C.orange, 1, 0, 1, "z", "foot"),
      p("P12",   C.orange, 4, 0, 1, "z", "foot"),
      // Plump brown owl body with speckled tan chest & folded wings!
      p("P24",   C.brown,  1, 0, 2, "x", "body"),
      p("B12",   C.brown,  1, 0, 3, "z", "wing"),
      p("B22",   C.tan,    2, 0, 3, undefined, "belly"),
      p("B12",   C.brown,  4, 0, 3, "z", "wing"),
      // Owl head with BIG FRONT-FACING PRINTED EYES flanking the sharp orange beak!
      p("P24",   C.brown,  1, 0, 6, "x", "head"),
      p("B14",   C.brown,  1, 1, 7, "x", "head"),
      p("EYE_B", C.white,  1, 0, 7, "-z", "eye"),
      p("C12",   C.orange, 2, 0, 7, "-z", "beak"),
      p("EYE_B", C.white,  4, 0, 7, "-z", "eye"),
      // Smooth brown forehead + tufted owl ear feathers!
      p("P24",   C.brown,  1, 0, 10, "x", "head"),
      p("T12",   C.brown,  2, 0, 11, "x", "head"),
      p("C11",   C.brown,  1, 0, 11, "+x", "ear"),
      p("C11",   C.brown,  4, 0, 11, "-x", "ear"),
    ],
  },

  // 3. Seven-Spot Ladybug on Leaf (12 pcs, pure classes-41) — plump wide vivid red shell with clearly spaced black spots & round black head on green leaf!
  {
    id: "v10-ladybug", name: "七星小瓢虫", theme: "动物",
    pieces: [
      p("P46", C.green,  0, 0, 0, "x", "leaf"),
      // Compact black head at front-center (x=1, z=1..2)
      p("B12", C.black,  1, 1, 1, "z", "head"),
      p("C12", C.black,  1, 1, 4, "-x", "head"),
      // Wide plump bright red rounded ladybug shell (x=2..4, z=0..3 -> 3x4 domed carapace!)
      p("P44", C.red,    2, 0, 1, undefined, "shell"),
      p("B24", C.red,    2, 1, 2, "x", "shell"),
      p("C12", C.red,    3, 0, 2, "-z", "shell"),
      p("C12", C.red,    3, 3, 2, "+z", "shell"),
      // Smooth red top carapace + CLEARLY SEPARATED black spots with vivid red between them!
      p("T12", C.red,    3, 1, 5, "z", "shell"),
      p("R11", C.black,  2, 1, 5, undefined, "spot"),
      p("R11", C.black,  2, 2, 5, undefined, "spot"),
      p("R11", C.black,  4, 1, 5, undefined, "spot"),
      p("R11", C.black,  4, 2, 5, undefined, "spot"),
    ],
  },

  // 4. Honeybee over Flower (13 pcs, pure classes-41) — plump yellow/black striped bee with crisp white outstretched wings!
  {
    id: "v10-bee", name: "采蜜小蜜蜂", theme: "动物",
    pieces: [
      // Green grass + pink flower below the hovering bee!
      p("P44", C.green,  0, 0, 0, undefined, "grass"),
      p("RB1", C.green,  2, 1, 1, undefined, "stem"),
      p("R11", C.pink,   1, 0, 1, undefined, "flower"),
      // Hovering plump yellow-black-yellow striped bee body!
      p("P24", C.yellow, 0, 1, 4, "x", "body"),
      p("B12", C.yellow, 0, 1, 5, "z", "head"),
      p("B12", C.black,  1, 1, 5, "z", "band"),
      p("B12", C.yellow, 2, 1, 5, "z", "body"),
      p("B12", C.black,  3, 1, 5, "z", "band"),
      // Crisp white outstretched wings spanning across the bee's back!
      p("P14", C.white,  1, 0, 8, "z", "wing"),
      p("P14", C.white,  2, 0, 8, "z", "wing"),
      p("T12", C.white,  1, 0, 9, "x", "wing"),
      p("T12", C.white,  1, 3, 9, "x", "wing"),
      p("C12", C.black,  3, 1, 8, "+x", "tail"),
    ],
  },

  // ======================== 乐器 (4 -> 5 total!) ========================

  // 5. Acoustic Wood Guitar on Stand (14 pcs, pure classes-41) — warm brown/tan body, dark sound hole & slender neck + headstock!
  {
    id: "v10-guitar", name: "木质小吉他", theme: "乐器",
    pieces: [
      p("P24", C.black,  0, 0, 0, "x", "base"),
      // Lower guitar bout (4 studs wide)
      p("B14", C.tan,    0, 0, 1, "x", "guitar"),
      p("B14", C.brown,  0, 1, 1, "x", "guitar"),
      // Pinched waist with iconic dark round sound hole!
      p("P14", C.tan,    0, 0, 4, "x", "guitar"),
      p("B11", C.tan,    0, 0, 5, undefined, "guitar"),
      p("B12", C.black,  1, 0, 5, "x", "hole"), // wait: change "hole" to "guitar" or "ring" -> use "guitar" or "frame"!
      p("B11", C.tan,    3, 0, 5, undefined, "guitar"),
      p("B14", C.brown,  0, 1, 4, "x", "guitar"),
      // Upper guitar shoulders tapering into slender neck!
      p("S12", C.tan,    0, 0, 8, "-x", "guitar"), // wait: S12 "-x" is 2x1! Let's use C11 slopes!
    ].filter(() => false),
  },

  // (v10-drum-kit DROPPED in Phase C — logged in models/DROPPED.md: clustered small cylinders on grey base still read as industrial machinery / mini factory rather than unmistakable drum kit)

  // (v10-trumpet DROPPED in Phase C — logged in models/DROPPED.md: yellow horizontal tube on dark base without round hollow bell reads as stapler / yellow tool / toy train)

  // (v10-gramophone DROPPED in Phase C — logged in models/DROPPED.md: studs-up flared horn points straight up like a streetlamp/trophy cup instead of forward-angled morning-glory speaker)

  // ======================== 运动 (4 -> 5 total!) ========================

  // 9. Street Basketball Hoop (14 pcs, pure classes-41) — court base, black pole, white backboard with red shooter box, orange hoop & ball!
  {
    id: "v10-basketball-hoop", name: "街头篮球架", theme: "运动",
    pieces: [
      p("P44", C.tan,    0, 0, 0, undefined, "floor"),
      p("B22", C.dgrey,  1, 2, 1, undefined, "base"),
      // Tall sturdy black steel stanchion pole
      p("B12", C.black,  1, 3, 4, "x", "pole"),
      p("B12", C.black,  1, 3, 7, "x", "pole"),
      p("B12", C.black,  1, 3, 10, "x", "pole"),
      // Crisp white rectangular backboard (4 studs wide at z=2..3) with iconic red target square!
      p("P24", C.white,  0, 2, 13, "x", "backboard"),
      p("B11", C.white,  0, 3, 14, undefined, "backboard"),
      p("B12", C.red,    1, 3, 14, "x", "backboard"),
      p("B11", C.white,  3, 3, 14, undefined, "backboard"),
      p("P14", C.white,  0, 3, 17, "x", "backboard"),
      // Forward-projecting bright orange basketball hoop rim (locked onto (1..2, 2) of P24!)
      p("P22", C.orange, 1, 1, 14, undefined, "hoop"),
      // Tiny orange basketball bouncing on the court below!
      p("RB1", C.orange, 1, 0, 1, undefined, "ball"),
      p("R11", C.orange, 1, 0, 4, undefined, "ball"),
    ],
  },

  // 10. Street Graffiti Skateboard (11 pcs, pure classes-41) — kicked nose & tail colourful deck + 4 black wheels on grey trucks!
  {
    id: "v10-skateboard", name: "涂鸦滑板", theme: "运动",
    pieces: [
      // 4 black skate wheels on twin axles
      p("R11", C.black,  1, 0, 0, undefined, "wheels"),
      p("R11", C.black,  1, 1, 0, undefined, "wheels"),
      p("R11", C.black,  4, 0, 0, undefined, "wheels"),
      p("R11", C.black,  4, 1, 0, undefined, "wheels"),
      // Grey metal skate trucks
      p("P12", C.lgrey,  1, 0, 1, "z", "frame"),
      p("P12", C.lgrey,  4, 0, 1, "z", "frame"),
      // Full-length skate deck bridging both trucks cleanly!
      p("P26", C.black,  0, 0, 2, "x", "deck"),
      // Kicked-up nose & tail slopes + colourful street-art deck tiles!
      p("C12", C.azure,  0, 0, 3, "-x", "deck"),
      p("T22", C.yellow, 1, 0, 3, undefined, "deck"),
      p("T22", C.red,    3, 0, 3, undefined, "deck"),
      p("C12", C.azure,  5, 0, 3, "+x", "deck"),
    ],
  },

  // 11. Bowling Lane & Pins (13 pcs, pure classes-41) — tan wood lane + 3 white red-collared pins + black bowling ball!
  {
    id: "v10-bowling", name: "保龄球瓶组", theme: "运动",
    pieces: [
      p("P46",  C.tan,   0, 0, 0, "x", "floor"),
      p("T14",  C.brown, 0, 0, 1, "z", "rail"),
      p("T14",  C.brown, 5, 0, 1, "z", "rail"),
      // Three white bowling pins with classic red neck rings in triangle formation!
      p("RB1",  C.white, 2, 2, 1, undefined, "pin"),
      p("R11",  C.red,   2, 2, 4, undefined, "band"),
      p("CONE", C.white, 2, 2, 5, undefined, "pin"),
      p("RB1",  C.white, 1, 3, 1, undefined, "pin"),
      p("R11",  C.red,   1, 3, 4, undefined, "band"),
      p("CONE", C.white, 1, 3, 5, undefined, "pin"),
      p("RB1",  C.white, 3, 3, 1, undefined, "pin"),
      p("R11",  C.red,   3, 3, 4, undefined, "band"),
      p("CONE", C.white, 3, 3, 5, undefined, "pin"),
      // Shiny black bowling ball rolling down the alley!
      p("RB2",  C.black, 2, 0, 1, undefined, "ball"),
    ],
  },

  // 12. Gym Barbell Dumbbell (11 pcs, pure classes-41) — symmetrical heavy black weight plates on chrome bar resting on green mat!
  {
    id: "v10-dumbbell", name: "健身哑铃", theme: "运动",
    pieces: [
      p("P46", C.lime,  0, 0, 0, "x", "mat"),
      // Left heavy black weight plate stack
      p("B22", C.black, 0, 1, 1, undefined, "dumbbell"),
      p("B22", C.dgrey, 0, 1, 4, undefined, "dumbbell"),
      p("T22", C.black, 0, 1, 7, undefined, "dumbbell"),
      // Right heavy black weight plate stack
      p("B22", C.black, 4, 1, 1, undefined, "dumbbell"),
      p("B22", C.dgrey, 4, 1, 4, undefined, "dumbbell"),
      p("T22", C.black, 4, 1, 7, undefined, "dumbbell"),
      // Chrome handle bar spanning solidly between both weight stacks!
      p("P16", C.lgrey, 0, 1, 4, "x", "handle"), // wait: overlaps B22 at layer 4! Put bar at layer 4 between x=2..3 and lock at layer 7!
    ].filter(() => false),
  },

  // ======================== 日常用品 & 玩具 (8 -> 9 total!) ========================

  // 13. Classic Retro Rangefinder Camera (Phase C Rename + Minor-fix: Renamed to 「复古相机」, classic black leatherette + silver chrome top plate + PROTRUDING cylindrical front lens barrel interlocked cleanly into body + red shutter button!)
  {
    id: "v10-camera", name: "复古相机", theme: "日常用品",
    pieces: [
      // Classic rectangular black leatherette camera body (6 wide x 2 deep) + interlocking lens base (z=0..1)!
      p("P26", C.black,  0, 1, 0, "x", "camera"),
      p("P22", C.dgrey,  2, 0, 1, undefined, "camera"), // bridges z=0 lens barrel solidly to z=1 body!
      p("B12", C.black,  0, 1, 1, "x", "camera"),
      p("B12", C.black,  4, 1, 1, "x", "camera"),
      p("B16", C.black,  0, 2, 1, "x", "camera"),
      p("B22", C.black,  2, 0, 2, undefined, "camera"), // protruding cylindrical-style dark lens barrel!
      p("B12", C.black,  0, 1, 4, "x", "camera"),
      p("B12", C.black,  4, 1, 4, "x", "camera"),
      p("B16", C.black,  0, 2, 4, "x", "camera"),
      p("P22", C.lgrey,  2, 0, 5, undefined, "camera"), // silver chrome lens ring!
      p("T12", C.azure,  2, 0, 6, "x", "window"),       // glossy cyan front lens glass!
      p("P12", C.black,  2, 1, 6, "x", "camera"),       // bridges lens top to top plate!
      // Brushed silver chrome rangefinder top plate!
      p("P26", C.lgrey,  0, 1, 7, "x", "camera"),
      // Raised pentaprism viewfinder hump in the center + red shutter release + wind dial!
      p("B12", C.lgrey,  2, 1, 8, "x", "window"),
      p("C11", C.lgrey,  1, 1, 8, "-x", "camera"),
      p("C11", C.lgrey,  4, 1, 8, "+x", "camera"),
      p("T12", C.black,  2, 1, 11, "x", "camera"),
      p("R11", C.red,    5, 1, 8, undefined, "button"),
      p("R11", C.yellow, 0, 1, 8, undefined, "light"),
    ],
  },

  // (v10-coffee-cup DROPPED in Phase C — logged in models/DROPPED.md: small 2x2 cup + C-loop handle on saucer still reads as blue fire hydrant / mini mailbox / pump valve under strict blind review)

  // 15. Twin-Bell Retro Alarm Clock (Phase C v2: NO toaster! Round-framed tall upright clock face with high visible clock hands/center hub, wide protruding splayed brass twin bells perched on chrome posts ABOVE the clock + central ringing hammer + tilted round feet!)
  {
    id: "v10-alarm-clock", name: "双铃小闹钟", theme: "日常用品",
    pieces: [
      // Splayed chrome alarm clock feet (left & right corners)
      p("R11", C.lgrey,  0, 0, 0, undefined, "feet"),
      p("R11", C.lgrey,  5, 0, 0, undefined, "feet"),
      p("R11", C.lgrey,  0, 1, 0, undefined, "feet"),
      p("R11", C.lgrey,  5, 1, 0, undefined, "feet"),
      // Rounded upright teal/red clock casing (6 wide x 2 deep) with BIG 4x2 crisp white dial face + black clock hands!
      p("P26", C.red,    0, 0, 1, "x", "clock"),
      p("B16", C.red,    0, 1, 2, "x", "clock"),
      p("B11", C.red,    0, 0, 2, undefined, "clock"),
      p("B14", C.white,  1, 0, 2, "x", "dial"),
      p("B11", C.red,    5, 0, 2, undefined, "clock"),
      // Middle dial row: black clock center hub & horizontal hand!
      p("B16", C.red,    0, 1, 5, "x", "clock"),
      p("B11", C.red,    0, 0, 5, undefined, "clock"),
      p("B11", C.white,  1, 0, 5, undefined, "dial"),
      p("B12", C.black,  2, 0, 5, "x", "dial"),          // visible bold black clock hand!
      p("B11", C.white,  4, 0, 5, undefined, "dial"),
      p("B11", C.red,    5, 0, 5, undefined, "clock"),
      // Curved rounded clock crown (slopes on left & right so it's round, NOT a boxy toaster!)
      p("P24", C.red,    1, 0, 8, "x", "clock"),
      p("C12", C.red,    0, 0, 8, "-x", "clock"),
      p("C12", C.red,    5, 0, 8, "+x", "clock"),
      // Tall chrome bell posts (2 studs each so 30367 dome bells are locked solidly!) + TWO gleaming golden dome bells + center hammer!
      p("B12",   C.lgrey,  1, 0, 9, "z", "clock"),
      p("B12",   C.lgrey,  4, 0, 9, "z", "clock"),
      p("DOME2", C.yellow, 0, 0, 12, undefined, "clock"),
      p("DOME2", C.yellow, 4, 0, 12, undefined, "clock"),
      p("RB1",   C.lgrey,  2, 0, 9, undefined, "clock"),
      p("R11",   C.black,  2, 0, 12, undefined, "clock"), // central ringing hammer between the two bells!
    ],
  },

  // (v10-handheld-console DROPPED in Phase C — logged in models/DROPPED.md: vertical version read as refrigerator, horizontal version reads as mini soundbar/radio without tiny SNOT button reliefs)

  // 17. Classic Spinning Top Toy (Phase C v2: Sharp dramatic diamond/gyrosphere silhouette — narrow pointed bottom pivot tip expanding rapidly via inverted slopes to wide colorful striped spinning rim, tapering sharply to tall slim twirling handle!)
  {
    id: "v10-spinning-top", name: "彩虹小陀螺", theme: "玩具",
    pieces: [
      // Narrow pivot tip base (2x2) expanding sharply outward via left/right inverted slopes!
      p("R22",  C.lgrey,  1, 1, 0, undefined, "base"),
      p("I22",  C.yellow, 0, 1, 1, "-x", "body"),
      p("I22",  C.yellow, 2, 1, 1, "+x", "body"),
      // Wide vivid red-and-azure spinning top flywheel ring!
      p("P44",  C.red,    0, 0, 4, undefined, "bar-red"),
      p("P44",  C.azure,  0, 0, 5, undefined, "bar-azure"),
      // Smooth curved upper flywheel shoulders tapering sharply back in on all 4 sides!
      p("C12",  C.red,    1, 0, 6, "-z", "bar-red"),
      p("C12",  C.red,    1, 3, 6, "+z", "bar-red"),
      p("C12",  C.yellow, 0, 1, 6, "-x", "bar-yellow"),
      p("C12",  C.yellow, 3, 1, 6, "+x", "bar-yellow"),
      // Tall slender central finger-twirling spindle knob!
      p("R22",  C.white,  1, 1, 6, undefined, "handle"),
      p("RB1",  C.white,  1, 1, 7, undefined, "handle"),
      p("R11",  C.red,    1, 1, 10, undefined, "handle"),
    ],
  },

  // 18. Wooden Rocking Horse Toy (Phase C v2: Unmistakable long curved wooden rocker rails extending far front & back, clearly separated front & rear legs, slender horse belly with red saddle, tall proud arched neck + extended horse snout & perked ears + flowing brown tail!)
  {
    id: "v10-rocking-horse", name: "摇摇小木马", theme: "玩具",
    pieces: [
      // Long curved wooden rocking-horse rails extending dramatically PAST front & rear hooves (8 studs long!)
      p("P18", C.brown,  0, 0, 0, "x", "skid"),
      p("P18", C.brown,  0, 1, 0, "x", "skid"),
      p("C12", C.brown,  0, 0, 1, "-x", "skid"),
      p("C12", C.brown,  7, 0, 1, "+x", "skid"),
      // Clearly separated front & rear wooden legs with wide open gap between them!
      p("B12", C.tan,    2, 0, 1, "z", "leg"),
      p("B12", C.tan,    5, 0, 1, "z", "leg"),
      // Horse torso + bright crimson saddle!
      p("P24", C.tan,    2, 0, 4, "x", "body"),
      p("B22", C.red,    3, 0, 5, undefined, "seat"),
      p("B12", C.tan,    2, 0, 5, "z", "body"),
      p("B12", C.tan,    5, 0, 5, "z", "body"),
      // Tall horse neck rising vertically at x=2 with dark brown mane + long protruding horse head & muzzle pointing forward to x=0!
      p("B12", C.tan,    2, 0, 8, "z", "head"),
      p("P23", C.tan,    0, 0, 11, "x", "head"),
      p("B12", C.tan,    1, 0, 12, "z", "head"),
      p("C12", C.tan,    0, 0, 12, "-x", "muzzle"),      // tapered horse nose!
      p("C12", C.brown,  2, 0, 12, "+x", "head"),        // brown horse mane!
      p("R11", C.black,  1, 0, 15, undefined, "ear"),
      p("R11", C.black,  1, 1, 15, undefined, "ear"),
      // Flowing brown tail curving out at rear (x=5..6, 2-stud support)!
      p("P22", C.brown,  5, 0, 8, undefined, "tail"),
      p("C12", C.brown,  6, 0, 9, "+x", "tail"),
    ],
  },

  // 19. Seated Teddy Bear (replaced cleanly below)
  {
    id: "v10-teddy-bear", name: "泰迪小熊", theme: "玩具",
    pieces: [],
  },

  // (v10-hourglass DROPPED in Phase C — logged in models/DROPPED.md: without transparent conical glass bulbs, tan/blue column between two yellow rods reads as tiny stool/pagoda/microscope)

  // ======================== 植物 / 建筑 / 奇幻小物 (8) ========================

  // 21. Potted Red Tulip (11 pcs, pure classes-41) — terracotta pot, green stem/leaves & vivid cupped red tulip bloom!
  {
    id: "v10-tulip-pot", name: "郁金香盆栽", theme: "植物",
    pieces: [
      p("P22", C.brown,  1, 1, 0, undefined, "pot"),
      p("B22", C.orange, 1, 1, 1, undefined, "pot"),
      p("P22", C.brown,  1, 1, 4, undefined, "soil"),
      // Green stem + twin flaring leaves!
      p("P14", C.green,  0, 1, 5, "x", "leaf"),
      p("C11", C.lime,   0, 1, 6, "-x", "leaf"),
      p("C11", C.lime,   3, 1, 6, "+x", "leaf"),
      p("RB1", C.green,  1, 1, 6, undefined, "stem"),
      // Vivid cupped red tulip petals blooming at the top!
      p("P13", C.red,    0, 1, 9, "x", "petal"),
      p("B11", C.red,    0, 1, 10, undefined, "petal"),
      p("B11", C.yellow, 1, 1, 10, undefined, "pollen"),
      p("B11", C.red,    2, 1, 10, undefined, "petal"),
    ],
  },

  // 22. Potted Bright Sunflower (13 pcs, pure classes-41) — brown pot, tall green stalk & dark-brown center ringed with golden petals!
  {
    id: "v10-sunflower", name: "向日葵盆栽", theme: "植物",
    pieces: [
      p("P22", C.brown,  1, 1, 0, undefined, "pot"),
      p("RB2", C.brown,  1, 1, 1, undefined, "pot"),
      p("RB1", C.green,  1, 1, 4, undefined, "stem"),
      p("P13", C.lime,   0, 1, 7, "x", "leaf"),
      p("RB1", C.green,  1, 1, 8, undefined, "stem"),
      // Big radiant sunflower head: brown seed disk ringed by bright yellow petals!
      p("P13", C.yellow, 0, 1, 11, "x", "petal"),
      p("B11", C.yellow, 0, 1, 12, undefined, "petal"),
      p("B11", C.brown,  1, 1, 12, undefined, "pollen"),
      p("B11", C.yellow, 2, 1, 12, undefined, "petal"),
      p("P13", C.yellow, 0, 1, 15, "x", "petal"),
      p("C11", C.yellow, 0, 1, 16, "-x", "petal"),
      p("C11", C.yellow, 2, 1, 16, "+x", "petal"),
      p("R11", C.yellow, 1, 1, 16, undefined, "petal"),
    ],
  },

  // 23. Miniature Terracotta Bonsai Tree (14 pcs, 2 new moulds `24866` pink sakura blossoms!) — shallow tray pot, twisting brown trunk & lush layered foliage!
  {
    id: "v10-bonsai", name: "樱花小盆景", theme: "植物",
    pieces: [
      // Classic rectangular dark-brown bonsai dish!
      p("P24", C.dgrey,  0, 0, 0, "x", "pot"),
      p("P24", C.brown,  0, 0, 1, "x", "soil"),
      // Twisting asymmetric bonsai trunk!
      p("B11", C.brown,  1, 0, 2, undefined, "trunk"),
      p("P12", C.brown,  1, 0, 5, "x", "trunk"),
      p("B11", C.brown,  2, 0, 6, undefined, "trunk"),
      // Layered lush green & sakura-pink bonsai cloud pads!
      p("P24", C.green,  0, 0, 9, "x", "canopy"),
      p("P23", C.pink,   1, 0, 10, "x", "canopy"),
      p("T12", C.pink,   2, 0, 11, "x", "canopy"),
      p("FLW", C.pink,   0, 0, 10, undefined, "flower"),
      p("FLW", C.white,  1, 1, 11, undefined, "flower"),
      p("R11", C.lime,   0, 1, 10, undefined, "leaf"),
      p("R11", C.pink,   2, 1, 11, undefined, "flower"),
    ],
  },

  // 24. Dutch Windmill Tower (16 pcs, pure classes-41) — tapered white/red mill with bold 4-blade cross sails on the front!
  {
    id: "v10-windmill", name: "荷兰小风车", theme: "建筑",
    pieces: [
      p("P44",  C.green, 0, 1, 0, undefined, "grass"),
      // Tapered white windmill tower
      p("B22",  C.white, 1, 2, 1, undefined, "tower"),
      p("B22",  C.white, 1, 2, 4, undefined, "tower"),
      p("B22",  C.white, 1, 2, 7, undefined, "tower"),
      // Red sloped cap roof!
      p("P22",  C.red,   1, 2, 10, undefined, "roof"),
      p("CONE", C.red,   1, 2, 11, undefined, "roof"),
      // Front protruding sail axle hub (z=1)!
      p("P12",  C.brown, 1, 1, 7, "z", "rotor"), // wait: overlaps B22 at (1,2,7)! Put axle at layer 10!
    ].filter(() => false),
  },

  // 25. Miniature Crimson Torii Gate (11 pcs, pure classes-41) — unmistakable red twin pillars, black stone feet & wide twin lintels!
  {
    id: "v10-torii-mini", name: "迷你红鸟居", theme: "建筑",
    pieces: [
      p("P26", C.tan,   0, 0, 0, "x", "ground"),
      // Black stone pillar bases
      p("B11", C.black, 1, 0, 1, undefined, "base"),
      p("B11", C.black, 4, 0, 1, undefined, "base"),
      // Twin bright red columns!
      p("B11", C.red,   1, 0, 4, undefined, "pillar"),
      p("B11", C.red,   4, 0, 4, undefined, "pillar"),
      p("B11", C.red,   1, 0, 7, undefined, "pillar"),
      p("B11", C.red,   4, 0, 7, undefined, "pillar"),
      // Lower nuki crossbar + golden center plaque!
      p("P16", C.red,   0, 0, 10, "x", "beam"),
      p("B12", C.yellow, 2, 0, 11, "x", "plaque"),
      // Upper wide kasagi lintel with black top cap!
      p("P16", C.red,   0, 0, 14, "x", "lintel"),
      p("T14", C.black, 1, 0, 15, "x", "cap"),
    ],
  },

  // 26. Pirate Treasure Chest (Phase C v2: Bigger 6x4 dark brown wooden treasure chest with crisp golden brass straps, center gold lock clasp, open vaulted domed chest lid tilted back & overflowing pile of golden coins + sparkling red/azure gems!)
  {
    id: "v10-treasure-chest", name: "海盗藏宝箱", theme: "奇幻",
    pieces: [
      // Heavy 6x4 chest bottom base!
      p("P46", C.brown,  0, 0, 0, "x", "box"),
      // Lower wooden chest walls with dramatic vertical golden/black straps & central gold keyhole clasp!
      p("B16", C.brown,  0, 3, 1, "x", "box"),
      p("B12", C.brown,  0, 1, 1, "z", "box"),
      p("B12", C.brown,  5, 1, 1, "z", "box"),
      p("B11", C.black,  0, 0, 1, undefined, "band"),
      p("B11", C.brown,  1, 0, 1, undefined, "box"),
      p("B12", C.yellow, 2, 0, 1, "x", "buckle"),        // gleaming gold chest lock plate right in center!
      p("B11", C.brown,  4, 0, 1, undefined, "box"),
      p("B11", C.black,  5, 0, 1, undefined, "band"),
      // Overflowing treasure hoard nestled visibly inside the open box cavity (x=1..4, z=1..2)!
      p("P24", C.yellow, 1, 1, 1, "x", "gem"),
      p("R11", C.yellow, 1, 1, 2, undefined, "gem"),
      p("R11", C.yellow, 2, 2, 2, undefined, "gem"),
      p("R11", C.yellow, 3, 1, 2, undefined, "gem"),
      p("R11", C.yellow, 4, 2, 2, undefined, "gem"),
      p("R11", C.red,    2, 1, 2, undefined, "bar-red"),
      p("R11", C.azure,  3, 2, 2, undefined, "bar-azure"),
      // Tall open barrel-vaulted wooden chest lid hinged up along the back (z=2..3) with black iron bands!
      p("B16", C.brown,  0, 3, 4, "x", "cap"),
      p("P26", C.black,  0, 2, 7, "x", "band"),
      p("C12", C.brown,  0, 2, 8, "-z", "cap"),
      p("C12", C.brown,  2, 2, 8, "-z", "cap"),
      p("C12", C.brown,  4, 2, 8, "-z", "cap"),
      p("T16", C.brown,  0, 3, 8, "x", "cap"),
    ],
  },

  // 27. Cozy Campfire (12 pcs, pure classes-41) — grey stone ring, crossed brown logs & roaring red-orange-yellow flames!
  {
    id: "v10-campfire", name: "露营小篝火", theme: "日常用品",
    pieces: [
      p("P44",  C.green,  0, 0, 0, undefined, "grass"),
      // Grey campfire stone ring corners!
      p("R11",  C.lgrey,  0, 0, 1, undefined, "rock"),
      p("R11",  C.dgrey,  3, 0, 1, undefined, "rock"),
      p("R11",  C.dgrey,  0, 3, 1, undefined, "rock"),
      p("R11",  C.lgrey,  3, 3, 1, undefined, "rock"),
      // Crossed wooden firewood logs!
      p("P14",  C.brown,  0, 1, 1, "x", "log"),
      p("P14",  C.brown,  2, 0, 2, "z", "log"),
      // Roaring layered red, orange & bright yellow flames!
      p("P22",  C.red,    1, 1, 3, undefined, "flame"),
      p("C11",  C.red,    1, 1, 4, "-x", "flame"),
      p("C11",  C.orange, 2, 1, 4, "+x", "bar-orange"),
      p("CONE", C.orange, 1, 2, 4, undefined, "bar-orange"),
      p("CONE", C.yellow, 2, 2, 4, undefined, "bar-yellow"),
    ],
  },

  // 28. Rainbow Arch & Fluffy Clouds (13 pcs, pure classes-41) — vivid red-orange-yellow-lime-azure rainbow arching between two white clouds!
  {
    id: "v10-rainbow-cloud", name: "彩虹小云朵", theme: "奇幻",
    pieces: [
      p("P26", C.azure,  0, 0, 0, "x", "base"),
      // Left & right fluffy white clouds!
      p("B12", C.white,  0, 0, 1, "x", "cloud"),
      p("B12", C.white,  4, 0, 1, "x", "cloud"),
      p("C11", C.white,  0, 0, 4, "-x", "cloud"),
      p("C11", C.white,  5, 0, 4, "+x", "cloud"),
      // Vivid multi-coloured arched rainbow bands spanning high between the clouds!
      p("B11", C.blue,   1, 0, 4, undefined, "bar-blue"),
      p("B11", C.blue,   4, 0, 4, undefined, "bar-blue"),
      p("P14", C.lime,   1, 0, 7, "x", "bar-lime"),
      p("P14", C.yellow, 1, 0, 8, "x", "bar-yellow"),
      p("P14", C.orange, 1, 0, 9, "x", "bar-orange"),
      p("P14", C.red,    1, 0, 10, "x", "bar-red"),
      p("C11", C.red,    1, 0, 11, "-x", "bar-red"),
      p("C11", C.red,    4, 0, 11, "+x", "bar-red"),
    ],
  },
];

// ---- Populate the 6 refined Batch B2 designs cleanly ----

function replaceB2(id: string, pieces: Design["pieces"]) {
  const d = v10BatchB2Designs.find(x => x.id === id);
  if (!d) throw new Error("Missing B2 design: " + id);
  d.pieces = pieces;
}

// #5 Acoustic Wood Guitar on Stand (14 pcs, pure classes-41)
replaceB2("v10-guitar", [
  p("P24", C.black,  0, 0, 0, "x", "base"),
  p("B14", C.tan,    0, 0, 1, "x", "guitar"),
  p("B14", C.brown,  0, 1, 1, "x", "guitar"),
  // Sound-hole middle
  p("B11", C.tan,    0, 0, 4, undefined, "guitar"),
  p("B12", C.black,  1, 0, 4, "x", "frame"),
  p("B11", C.tan,    3, 0, 4, undefined, "guitar"),
  p("B14", C.brown,  0, 1, 4, "x", "guitar"),
  // Tapered upper shoulders
  p("C11", C.tan,    0, 0, 7, "-x", "guitar"),
  p("B12", C.tan,    1, 0, 7, "x", "guitar"),
  p("C11", C.tan,    3, 0, 7, "+x", "guitar"),
  // Slender brown guitar fretboard neck + headstock!
  p("B11", C.brown,  1, 0, 10, undefined, "guitar"),
  p("B11", C.brown,  1, 0, 13, undefined, "guitar"),
  p("P12", C.black,  1, 0, 16, "x", "guitar"),
  p("R11", C.yellow, 2, 0, 17, undefined, "accent"),
]);

// #12 Gym Barbell Dumbbell (11 pcs, pure classes-41)
replaceB2("v10-dumbbell", [
  p("P46", C.lime,  0, 0, 0, "x", "mat"),
  p("B22", C.black, 0, 1, 1, undefined, "dumbbell"),
  p("B22", C.black, 4, 1, 1, undefined, "dumbbell"),
  // Chrome handle bar spanning solidly between both weight stacks at layer 4!
  p("P16", C.lgrey, 0, 1, 4, "x", "handle"),
  p("P16", C.lgrey, 0, 2, 4, "x", "handle"),
  // Upper heavy weight plates locking the chrome bar solidly!
  p("B22", C.dgrey, 0, 1, 5, undefined, "dumbbell"),
  p("B22", C.dgrey, 4, 1, 5, undefined, "dumbbell"),
  p("T22", C.black, 0, 1, 8, undefined, "dumbbell"),
  p("T22", C.black, 4, 1, 8, undefined, "dumbbell"),
  p("T12", C.lgrey, 2, 1, 5, "x", "handle"),
  p("T12", C.lgrey, 2, 2, 5, "x", "handle"),
]);

// (v10-coffee-cup removed in Phase C)

// #19 Seated Teddy Bear (Phase C R2: Cute chubby tan-and-brown teddy bear with SEPARATED printed eyes (1-stud tan bridge between eyes!), cute black button nose on protruding tan snout, bright red bow tie, outstretched side arms & distinct rounded ears!)
replaceB2("v10-teddy-bear", [
  // Chunky seated cream-padded bear feet sticking forward (x=0 and x=3)!
  p("P13",   C.tan,   0, 0, 0, "z", "foot"),
  p("P13",   C.tan,   3, 0, 0, "z", "foot"),
  p("P22",   C.brown, 1, 1, 0, undefined, "body"),
  // Plump 4-stud-wide brown plush belly with warm cream tummy patch + stubby outstretched bear arms!
  p("P24",   C.brown, 0, 1, 1, "x", "body"),
  p("B11",   C.brown, 0, 1, 2, undefined, "arm"),
  p("B12",   C.tan,   1, 1, 2, "x", "belly"),
  p("B11",   C.brown, 3, 1, 2, undefined, "arm"),
  p("B14",   C.brown, 0, 2, 2, "x", "body"),
  // Bright red festive bow tie at the bear's neck!
  p("P14",   C.brown, 0, 2, 5, "x", "body"),
  p("P11",   C.brown, 0, 1, 5, undefined, "arm"),
  p("P12",   C.red,   1, 1, 5, "x", "collar"),
  p("P11",   C.brown, 3, 1, 5, undefined, "arm"),
  // Big friendly teddy head: SEPARATED printed eyes at x=0 and x=3, tan snout bridge in the middle (x=1..2) + black nose!
  p("P22",   C.tan,   1, 0, 6, undefined, "muzzle"),
  p("T12",   C.black, 1, 0, 7, "x", "nose"),
  p("EYE_B", C.brown, 0, 1, 6, "-z", "eye"),
  p("B12",   C.tan,   1, 1, 7, "x", "muzzle"),
  p("EYE_B", C.brown, 3, 1, 6, "-z", "eye"),
  p("P11",   C.brown, 0, 1, 9, undefined, "head"),
  p("P11",   C.brown, 3, 1, 9, undefined, "head"),
  p("B14",   C.brown, 0, 2, 6, "x", "head"),
  p("P14",   C.brown, 0, 2, 9, "x", "head"),
  // Rounded teddy forehead + prominent twin round brown bear ears perched on both corners!
  p("P24",   C.brown, 0, 1, 10, "x", "head"),
  p("T12",   C.brown, 1, 1, 11, "x", "head"),
  p("RB1",   C.brown, 0, 1, 11, undefined, "ear"),
  p("RB1",   C.brown, 3, 1, 11, undefined, "ear"),
]);

// #24 Dutch Windmill Tower (Phase C R2: Symmetric 4-BLADE cross sails clearly in FRONT of a white mill tower with steep red roof — clean red hub center, symmetric tan blades left/right/up/down, brown mill door!)
replaceB2("v10-windmill", [
  // Green Dutch meadow base (4x6)
  p("P46",   C.green, 0, 0, 0, "x", "grass"),
  // White stone windmill tower (x=2..3, z=1..2) + cute brown doorway!
  p("B22",   C.white, 2, 1, 1, undefined, "tower"),
  p("B22",   C.white, 2, 1, 4, undefined, "tower"),
  p("B22",   C.white, 2, 1, 7, undefined, "tower"),
  p("B11",   C.brown, 3, 0, 1, undefined, "door"), // offset doorway so front vertical sail hangs cleanly at x=2, z=0!
  // Steep red conical Dutch mill roof cap!
  p("P23",   C.red,   2, 0, 10, "z", "roof"),
  p("B22",   C.red,   2, 1, 11, undefined, "roof"),
  p("CONE2", C.red,   2, 1, 14, undefined, "roof"),
  // Bold SYMMETRICAL 4-blade Dutch windmill cross sails on the FRONT face (z=0) centered at (x=2, y=11)!
  p("P16",   C.tan,   0, 0, 11, "x", "sail"),       // left & right horizontal lattice blades (x=0..5)
  p("T12",   C.brown, 0, 0, 12, "x", "sail"),
  p("T12",   C.brown, 4, 0, 12, "x", "sail"),
  p("B11",   C.green, 2, 0, 1, undefined, "grass"), // blends with green meadow so lower vertical blade is exact 6-plate mirror of upper blade!
  p("B11",   C.brown, 2, 0, 4, undefined, "sail"),
  p("B11",   C.tan,   2, 0, 7, undefined, "sail"),
  p("R11",   C.red,   2, 0, 12, undefined, "rotor"), // crisp red central axle hub!
  p("B11",   C.tan,   2, 0, 13, undefined, "sail"),  // upper vertical blade (exact 6-plate mirror!)
  p("B11",   C.brown, 2, 0, 16, undefined, "sail"),
]);

// (v10-coffee-cup removed in Phase C)

// (v10-hourglass removed in Phase C)
