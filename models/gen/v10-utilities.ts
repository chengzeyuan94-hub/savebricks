// Series F Phase B — 14 genuinely useful, distinct desktop / storage / fridge utility builds.
// Every design is <= 30 pieces, non-overlapping with existing box/desk/fridge families,
// and storage items declare explicit cavityCm dimensions.
import { C, p as u, standsOnTable, toModel } from "../src/lib";
import { checkModel } from "../../core/checker";
import type { Catalogue, Placement } from "../../core/types";
import type { LibraryCandidate, UtilityCandidate } from "../../core/generators/types";

interface UtilityDef {
  id: string;
  name: string;
  category: "desk" | "box" | "base";
  style: string;
  size: string;
  usage: string;
  cavityCm?: { width: number; depth: number; height: number };
  pieces: Placement[];
}

export const UTILITIES: UtilityDef[] = [
  // 1. Business Card / Photo Stand (13 pcs, pure classes-41)
  {
    id: "v10-util-card-stand",
    name: "名片照片立架",
    category: "desk",
    style: "card-stand",
    size: "6x4",
    usage: "前槽卡名片、小照片或明信片，倾斜稳立桌面",
    pieces: [
      u("P46", C.white, 0, 0, 0, "x", "base"),
      // Front retaining lip + smooth 1-stud card groove at z=1!
      u("P16", C.blue,  0, 0, 1, "x", "rim"),
      u("T14", C.azure, 1, 0, 2, "x", "accent"),
      u("T14", C.lgrey, 0, 1, 1, "x", "slot"),
      u("T12", C.lgrey, 4, 1, 1, "x", "slot"),
      // Sloped backrest behind the card groove (z=2..3)
      u("B16", C.white, 0, 2, 1, "x", "backrest"),
      u("B16", C.white, 0, 3, 1, "x", "backrest"),
      u("S22", C.blue,  0, 2, 4, "-z", "backrest"),
      u("S22", C.blue,  2, 2, 4, "-z", "backrest"),
      u("S22", C.blue,  4, 2, 4, "-z", "backrest"),
      u("T14", C.azure, 0, 3, 7, "x", "cap"),
      u("T12", C.azure, 4, 3, 7, "x", "cap"),
    ],
  },

  // 2. Ring & Earring Valet Dish with Central Cone (13 pcs, pure classes-41)
  {
    id: "v10-util-ring-dish",
    name: "戒指小物托盘",
    category: "box",
    style: "ring-dish",
    size: "6x6",
    usage: "中柱套放戒指，浅盘顺手放耳钉、手链或发圈",
    cavityCm: { width: 3.2, depth: 3.2, height: 0.6 },
    pieces: [
      u("P46", C.white, 0, 0, 0, "x", "base"),
      u("P26", C.white, 0, 4, 0, "x", "base"),
      // Smooth dish floor (4x4 interior)
      u("T24", C.pink,  1, 1, 1, "x", "floor"),
      u("T14", C.pink,  1, 4, 1, "x", "floor"),
      u("T11", C.pink,  1, 3, 1, undefined, "floor"),
      u("T11", C.pink,  4, 3, 1, undefined, "floor"),
      // Raised rim around all 4 edges (bridging the two base plates solidly!)
      u("P16", C.dgrey, 0, 0, 1, "x", "rim"),
      u("P16", C.dgrey, 0, 5, 1, "x", "rim"),
      u("P14", C.dgrey, 0, 1, 1, "z", "rim"),
      u("P14", C.dgrey, 5, 1, 1, "z", "rim"),
      // Central ring-holder pillar + golden cone spire
      u("B12", C.white, 2, 3, 1, "x", "post"),
      u("RB1", C.yellow, 2, 3, 4, undefined, "post"),
      u("CONE", C.yellow, 2, 3, 7, undefined, "post"),
    ],
  },

  // 3. T-Bar Wristwatch Stand (15 pcs, pure classes-41)
  {
    id: "v10-util-watch-stand",
    name: "手表立架",
    category: "desk",
    style: "watch-stand",
    size: "6x4",
    usage: "上方横梁自然托住手表表带，底层浅托可放备用表扣或钥匙",
    pieces: [
      u("P46", C.black, 0, 0, 0, "x", "base"),
      u("B24", C.dgrey, 1, 1, 1, "x", "plinth"),
      u("T14", C.lgrey, 1, 0, 1, "x", "tray"),
      u("T14", C.lgrey, 1, 3, 1, "x", "tray"),
      // Solid central column (3 bricks tall)
      u("B22", C.black, 2, 1, 4, undefined, "pillar"),
      u("B22", C.dgrey, 2, 1, 7, undefined, "pillar"),
      u("B22", C.black, 2, 1, 10, undefined, "pillar"),
      // Wide padded T-bar watch cradle (6 studs wide, smoothly beveled!)
      u("P26", C.dgrey, 0, 1, 13, "x", "beam"),
      u("B16", C.tan,   0, 1, 14, "x", "cushion"),
      u("B16", C.tan,   0, 2, 14, "x", "cushion"),
      u("C12", C.tan,   0, 1, 17, "-x", "cushion"),
      u("C12", C.tan,   5, 1, 17, "+x", "cushion"),
      u("T24", C.tan,   1, 1, 17, "x", "cushion"),
      u("R11", C.yellow, 0, 0, 1, undefined, "accent"),
      u("R11", C.yellow, 5, 0, 1, undefined, "accent"),
    ],
  },

  // 4. Geometric Tile Mug Coaster (12 pcs, pure classes-41)
  {
    id: "v10-util-coaster",
    name: "拼色几何杯垫",
    category: "desk",
    style: "coaster",
    size: "8x8",
    usage: "6.4×6.4 cm 隔热平整杯垫，适配常见马克杯与玻璃水杯",
    pieces: [
      // 4x4 plates arranged in 2x2 grid (8x8 total), locked across both seams by 2x4 tiles!
      u("P44", C.black, 0, 0, 0, undefined, "base"),
      u("P44", C.black, 4, 0, 0, undefined, "base"),
      u("P44", C.black, 0, 4, 0, undefined, "base"),
      u("P44", C.black, 4, 4, 0, undefined, "base"),
      // Cross-bridging 2x4 tiles locking all 4 base plates across both X and Z seams!
      u("T24", C.white, 0, 2, 1, "z", "floor"),
      u("T24", C.azure, 2, 2, 1, "x", "floor"),
      u("T24", C.white, 2, 4, 1, "x", "floor"),
      u("T24", C.azure, 6, 2, 1, "z", "floor"),
      u("T24", C.azure, 0, 0, 1, "x", "floor"),
      u("T24", C.white, 4, 0, 1, "x", "floor"),
      u("T24", C.white, 0, 6, 1, "x", "floor"),
      u("T24", C.azure, 4, 6, 1, "x", "floor"),
    ],
  },

  // 5. Desktop Key Hook Stand (16 pcs, pure classes-41)
  {
    id: "v10-util-key-hook",
    name: "桌面钥匙挂架",
    category: "desk",
    style: "key-hook",
    size: "6x4",
    usage: "双钩挂门禁卡或车钥匙，底座托盘可顺手放硬币",
    pieces: [
      u("P46", C.brown, 0, 0, 0, "x", "base"),
      u("T24", C.tan,   1, 0, 1, "x", "tray"),
      u("B16", C.brown, 0, 3, 1, "x", "wall"),
      u("B16", C.brown, 0, 2, 1, "x", "wall"),
      // Twin sturdy side pillars + top beam
      u("B12", C.brown, 0, 3, 4, "x", "pillar"),
      u("B12", C.brown, 4, 3, 4, "x", "pillar"),
      u("B12", C.brown, 0, 3, 7, "x", "pillar"),
      u("B12", C.brown, 4, 3, 7, "x", "pillar"),
      u("B16", C.brown, 0, 3, 10, "x", "beam"),
      // Two forward-projecting hooks with upturned safety tips
      u("P13", C.yellow, 1, 1, 13, "z", "hook"),
      u("P13", C.yellow, 4, 1, 13, "z", "hook"),
      u("P11", C.yellow, 1, 1, 14, undefined, "hook"),
      u("P11", C.yellow, 4, 1, 14, undefined, "hook"),
      u("P16", C.brown,  0, 3, 14, "x", "cap"),
      u("T14", C.tan,    0, 3, 15, "x", "cap"),
      u("T12", C.tan,    4, 3, 15, "x", "cap"),
    ],
  },

  // 6. Earbud Case Cradle Dock (18 pcs, pure classes-41)
  {
    id: "v10-util-earbud-dock",
    name: "耳机盒桌面座",
    category: "box",
    style: "earbud-dock",
    size: "8x5",
    usage: "内腔贴合常见蓝牙耳机充电盒，前口留槽方便单手拿取",
    cavityCm: { width: 4.8, depth: 2.4, height: 1.9 },
    pieces: [
      u("P44", C.lgrey, 0, 0, 0, undefined, "base"),
      u("P44", C.lgrey, 4, 0, 0, undefined, "base"),
      u("P18", C.lgrey, 0, 4, 0, "x", "base"),
      // Left & right walls bridging z=0..4
      u("B14", C.white, 0, 0, 1, "z", "wall"),
      u("B14", C.white, 7, 0, 1, "z", "wall"),
      u("B14", C.white, 0, 1, 4, "z", "wall"),
      u("B14", C.white, 7, 1, 4, "z", "wall"),
      // Back wall bridging x=0..7!
      u("B18", C.white, 0, 4, 1, "x", "wall"),
      u("B16", C.white, 1, 4, 4, "x", "wall"),
      // Front corner tabs leaving wide 4-stud center pickup & cable opening!
      u("B12", C.azure, 0, 0, 4, "x", "rim"),
      u("B12", C.azure, 6, 0, 4, "x", "rim"),
      // Smooth tiled interior floor (6x3 cavity)
      u("T24", C.azure, 1, 1, 1, "x", "floor"),
      u("T12", C.azure, 5, 1, 1, "z", "floor"),
      u("T14", C.azure, 2, 3, 1, "x", "floor"),
      // Top rim tiles
      u("T14", C.azure, 0, 4, 7, "x", "cap"),
      u("T14", C.azure, 4, 4, 7, "x", "cap"),
      u("T14", C.azure, 0, 0, 7, "z", "cap"),
      u("T14", C.azure, 7, 0, 7, "z", "cap"),
    ],
  },

  // 7. Sticky Note / Memo Tray (18 pcs, pure classes-41)
  {
    id: "v10-util-memo-stand",
    name: "便签纸收纳盒",
    category: "box",
    style: "memo-tray",
    size: "10x8",
    usage: "前缘开口设计，放小号便利贴或名片一抽即取",
    cavityCm: { width: 6.4, depth: 5.6, height: 1.9 },
    pieces: [
      u("P46", C.tan,   0, 0, 0, "x", "base"),
      u("P44", C.tan,   6, 0, 0, undefined, "base"),
      u("P46", C.tan,   0, 4, 0, "x", "base"),
      u("P44", C.tan,   6, 4, 0, undefined, "base"),
      // Back wall bridging left & right base halves!
      u("B16", C.brown, 0, 7, 1, "x", "wall"),
      u("B14", C.brown, 6, 7, 1, "x", "wall"),
      u("B14", C.brown, 0, 7, 4, "x", "wall"),
      u("B16", C.brown, 4, 7, 4, "x", "wall"),
      // Left & right side walls bridging front & back base halves!
      u("B16", C.brown, 0, 1, 1, "z", "wall"),
      u("B16", C.brown, 9, 1, 1, "z", "wall"),
      u("B16", C.brown, 0, 1, 4, "z", "wall"),
      u("B16", C.brown, 9, 1, 4, "z", "wall"),
      // Front corner retainers + thin sill bridging x=0..9!
      u("B12", C.yellow, 0, 0, 1, "x", "rim"),
      u("B12", C.yellow, 8, 0, 1, "x", "rim"),
      u("P16", C.yellow, 2, 0, 1, "x", "rim"),
      u("T14", C.yellow, 0, 7, 7, "x", "cap"),
      u("T14", C.yellow, 6, 7, 7, "x", "cap"),
    ],
  },

  // 8. Eyeglass Nose-Bridge Rest (13 pcs, pure classes-41)
  {
    id: "v10-util-glasses-rest",
    name: "眼镜鼻托立架",
    category: "desk",
    style: "glasses-rest",
    size: "6x4",
    usage: "把眼镜架在立柱鼻梁上，镜片悬空不刮花桌面",
    pieces: [
      u("P46", C.white, 0, 0, 0, "x", "base"),
      u("T14", C.azure, 1, 0, 1, "x", "accent"),
      // Solid sculpted column
      u("B24", C.tan,    1, 2, 1, "x", "head"),
      u("B24", C.tan,    1, 2, 4, "x", "head"),
      u("B24", C.tan,    1, 2, 7, "x", "head"),
      // Cheek pillars flanking the prominent nose bridge + cute dark eyes above!
      u("B11", C.tan,    1, 1, 1, undefined, "head"),
      u("B11", C.tan,    4, 1, 1, undefined, "head"),
      u("B11", C.tan,    1, 1, 4, undefined, "head"),
      u("B11", C.tan,    4, 1, 4, undefined, "head"),
      u("B11", C.black,  1, 1, 7, undefined, "eye"),
      u("B11", C.black,  4, 1, 7, undefined, "eye"),
      // Prominent sculpted nose bridge jutting forward to catch eyeglass frames!
      u("B12", C.orange, 2, 1, 1, "x", "nose"),
      u("S22", C.orange, 2, 0, 4, "-z", "nose"),
      u("C12", C.orange, 2, 1, 7, "-z", "nose"),
      // Forehead & flat brown hair cap
      u("B24", C.tan,    1, 2, 10, "x", "head"),
      u("T24", C.brown,  1, 2, 13, "x", "cap"),
    ],
  },

  // 9. Twin Pen / Stylus Bridge Rest (14 pcs, pure classes-41)
  {
    id: "v10-util-pen-bridge",
    name: "双笔横卧架",
    category: "desk",
    style: "pen-bridge",
    size: "6x5",
    usage: "两道光滑凹槽水平承托钢笔、中性笔或触控笔，防止滚落",
    pieces: [
      u("P46", C.dgrey,  0, 0, 0, "x", "base"),
      u("P16", C.dgrey,  0, 4, 0, "x", "base"),
      // Side end walls bridging z=0..4!
      u("B12", C.black,  0, 0, 1, "z", "rail"),
      u("B12", C.black,  5, 0, 1, "z", "rail"),
      u("B12", C.black,  0, 3, 1, "z", "rail"),
      u("B12", C.black,  5, 3, 1, "z", "rail"),
      // Three raised ridges creating TWO 1-stud smooth pen slots (z=1 & z=3)
      u("P14", C.orange, 1, 0, 1, "x", "rail"),
      u("B16", C.black,  0, 2, 1, "x", "rail"),
      u("P14", C.orange, 1, 4, 1, "x", "rail"),
      u("T14", C.lgrey,  1, 1, 1, "x", "slot"),
      u("T14", C.lgrey,  1, 3, 1, "x", "slot"),
      u("T14", C.orange, 1, 2, 4, "x", "cap"),
      u("T11", C.orange, 0, 2, 4, undefined, "cap"),
      u("T11", C.orange, 5, 2, 4, undefined, "cap"),
    ],
  },

  // 10. Three-Slot Weighted Cable Comb (16 pcs, pure classes-41)
  {
    id: "v10-util-cable-comb",
    name: "三槽桌面理线梳",
    category: "desk",
    style: "cable-comb",
    size: "8x4",
    usage: "三道独立理线槽固定手机/电脑数据线，拔下不滑落桌底",
    pieces: [
      u("P44", C.black, 0, 0, 0, undefined, "base"),
      u("P44", C.black, 4, 0, 0, undefined, "base"),
      // Continuous rear spine bridging the two 4x4 plates solidly!
      u("B18", C.black, 0, 3, 1, "x", "wall"),
      // 4 front comb teeth creating 3 clean 1-stud wide cable channels (x=1, x=3, x=5)!
      u("B13", C.dgrey, 0, 0, 1, "z", "posts"),
      u("B13", C.dgrey, 2, 0, 1, "z", "posts"),
      u("B13", C.dgrey, 4, 0, 1, "z", "posts"),
      u("B23", C.dgrey, 6, 0, 1, "z", "posts"),
      // Smooth tiled channels at x=1, 3, 5
      u("T12", C.lgrey, 1, 0, 1, "z", "slot"),
      u("T12", C.lgrey, 3, 0, 1, "z", "slot"),
      u("T12", C.lgrey, 5, 0, 1, "z", "slot"),
      // Colour-coded channel caps so each cable has its own lane!
      u("T14", C.red,    0, 0, 4, "z", "cap"),
      u("T14", C.yellow, 2, 0, 4, "z", "cap"),
      u("T14", C.azure,  4, 0, 4, "z", "cap"),
      u("T24", C.lime,   6, 0, 4, "z", "cap"),
      u("T11", C.lgrey,  1, 2, 1, undefined, "slot"),
      u("T11", C.lgrey,  3, 2, 1, undefined, "slot"),
      u("T11", C.lgrey,  5, 2, 1, undefined, "slot"),
    ],
  },

  // 11. Mini Paperclip & SD Card Cube Box (18 pcs, pure classes-41)
  {
    id: "v10-util-sticky-cube",
    name: "迷你杂物方盒",
    category: "box",
    style: "mini-cube",
    size: "6x6",
    usage: "小巧方盒收纳回形针、内存卡、取卡针或橡皮",
    cavityCm: { width: 3.2, depth: 3.2, height: 2.9 },
    pieces: [
      u("P46", C.white, 0, 0, 0, "x", "base"),
      u("P26", C.white, 0, 4, 0, "x", "base"),
      // Layer 1 (lime)
      u("B16", C.lime,  0, 0, 1, "x", "wall"),
      u("B16", C.lime,  0, 5, 1, "x", "wall"),
      u("B14", C.lime,  0, 1, 1, "z", "wall"),
      u("B14", C.lime,  5, 1, 1, "z", "wall"),
      // Layer 4 (white, staggered corners!)
      u("B16", C.white, 0, 0, 4, "z", "wall"),
      u("B16", C.white, 5, 0, 4, "z", "wall"),
      u("B14", C.white, 1, 0, 4, "x", "wall"),
      u("B14", C.white, 1, 5, 4, "x", "wall"),
      // Layer 7 (deep green collar)
      u("B16", C.green, 0, 0, 7, "x", "wall"),
      u("B16", C.green, 0, 5, 7, "x", "wall"),
      u("B14", C.green, 0, 1, 7, "z", "wall"),
      u("B14", C.green, 5, 1, 7, "z", "wall"),
      // Smooth lime rim tiles on front & back
      u("T14", C.lime,  0, 0, 10, "x", "rim"),
      u("T12", C.lime,  4, 0, 10, "x", "rim"),
      u("T14", C.lime,  0, 5, 10, "x", "rim"),
      u("T12", C.lime,  4, 5, 10, "x", "rim"),
    ],
  },

  // 12. Low-Profile Charging Phone Dock (20 pcs, pure classes-41)
  {
    id: "v10-util-phone-dock",
    name: "带线槽手机支架",
    category: "desk",
    style: "phone-dock",
    size: "8x6",
    usage: "横竖屏皆可稳放手机，前槽居中留空方便边充边看",
    pieces: [
      u("P44", C.dgrey, 0, 0, 0, undefined, "base"),
      u("P44", C.dgrey, 4, 0, 0, undefined, "base"),
      u("P28", C.dgrey, 0, 4, 0, "x", "base"),
      // Front twin retaining lugs (leaving 4-stud center charging-cable notch!)
      u("B12", C.orange, 0, 0, 1, "x", "rim"),
      u("B12", C.orange, 6, 0, 1, "x", "rim"),
      u("T14", C.lgrey,  2, 0, 1, "x", "slot"),
      u("T14", C.lgrey,  0, 1, 1, "x", "slot"),
      u("T14", C.lgrey,  4, 1, 1, "x", "slot"),
      // Side walls bridging ALL base plates across z=2..5!
      u("B14", C.dgrey, 0, 2, 1, "z", "wall"),
      u("B14", C.dgrey, 7, 2, 1, "z", "wall"),
      // Stepped angled backrest bridging left & right halves!
      u("B16", C.dgrey, 1, 3, 1, "x", "backrest"),
      u("B16", C.dgrey, 1, 4, 1, "x", "backrest"),
      u("B16", C.dgrey, 1, 5, 1, "x", "backrest"),
      u("B18", C.dgrey, 0, 4, 4, "x", "backrest"),
      u("B18", C.dgrey, 0, 5, 4, "x", "backrest"),
      u("B18", C.dgrey, 0, 5, 7, "x", "backrest"),
      u("S12", C.black, 0, 2, 4, "-z", "backrest"),
      u("S12", C.black, 7, 2, 4, "-z", "backrest"),
      u("T14", C.orange, 0, 5, 10, "x", "cap"),
      u("T14", C.orange, 4, 5, 10, "x", "cap"),
    ],
  },

  // 13. Compact Magnetic Fridge Memo/Key Shelf (15 pcs, pure classes-41)
  {
    id: "v10-util-fridge-clip",
    name: "磁吸迷你托架",
    category: "desk",
    style: "fridge-shelf",
    size: "6x3",
    usage: "背面预留磁贴位吸附冰箱，前方浅槽夹便签、门票或放小钥匙",
    pieces: [
      u("P26", C.white, 0, 1, 0, "x", "base"),
      u("P16", C.white, 0, 0, 0, "x", "base"),
      // Back wall
      u("B16", C.red,   0, 2, 1, "x", "wall"),
      u("B14", C.white, 1, 2, 4, "x", "wall"),
      u("B16", C.red,   0, 2, 7, "x", "wall"),
      // Side gusset arms locking front shelf to back wall!
      u("B12", C.white, 0, 0, 1, "z", "wall"),
      u("B12", C.white, 5, 0, 1, "z", "wall"),
      u("B12", C.white, 0, 1, 4, "z", "wall"),
      u("B12", C.white, 5, 1, 4, "z", "wall"),
      // Front retaining lip + smooth tray floor
      u("P14", C.red,   1, 0, 1, "x", "rim"),
      u("T14", C.yellow, 1, 1, 1, "x", "floor"),
      u("T14", C.white, 1, 0, 2, "x", "rim"),
      u("T14", C.white, 0, 2, 10, "x", "cap"),
      u("T12", C.white, 4, 2, 10, "x", "cap"),
      u("R11", C.yellow, 0, 0, 4, undefined, "accent"),
    ],
  },

  // 14. Rounded-Corner Entryway Coin & Lipstick Valet Tray (21 pcs, 4 new moulds `25269` smooth rounded corners!)
  {
    id: "v10-util-coin-tray",
    name: "圆角玄关零钱盘",
    category: "box",
    style: "coin-tray",
    size: "8x6",
    usage: "放玄关或梳妆台收零钱、口红、门卡，四角圆润不刮手",
    cavityCm: { width: 4.8, depth: 3.2, height: 1.0 },
    pieces: [
      u("P44", C.tan,   0, 0, 0, undefined, "base"),
      u("P44", C.tan,   4, 0, 0, undefined, "base"),
      u("P28", C.tan,   0, 4, 0, "x", "base"),
      // Smooth tiled interior floor (6x4)
      u("T24", C.white, 1, 1, 1, "x", "floor"),
      u("T24", C.white, 1, 3, 1, "x", "floor"),
      u("T22", C.white, 5, 1, 1, undefined, "floor"),
      u("T22", C.white, 5, 3, 1, undefined, "floor"),
      // Perimeter raised rim bridging all base plates!
      u("P16", C.brown, 1, 0, 1, "x", "rim"),
      u("P16", C.brown, 1, 5, 1, "x", "rim"),
      u("P16", C.brown, 0, 0, 1, "z", "rim"),
      u("P16", C.brown, 7, 0, 1, "z", "rim"),
      u("T14", C.tan,   1, 0, 2, "x", "rim"),
      u("T12", C.tan,   5, 0, 2, "x", "rim"),
      u("T14", C.tan,   1, 5, 2, "x", "rim"),
      u("T12", C.tan,   5, 5, 2, "x", "rim"),
      u("T14", C.tan,   0, 1, 2, "z", "rim"),
      u("T14", C.tan,   7, 1, 2, "z", "rim"),
      // 4 new-mould 25269 rounded corner quarter-tiles!
      u("TQ1", C.brown, 0, 0, 2, "-x-z", "corners"),
      u("TQ1", C.brown, 7, 0, 2, "+x-z", "corners"),
      u("TQ1", C.brown, 0, 5, 2, "-x+z", "corners"),
      u("TQ1", C.brown, 7, 5, 2, "+x+z", "corners"),
    ],
  },
];

export function v10UtilityCandidates(catalogue: Catalogue): LibraryCandidate[] {
  return UTILITIES.map((def): UtilityCandidate => {
    const model = toModel({ id: def.id, name: def.name, theme: "日常用品", pieces: def.pieces });
    const { stats } = checkModel(model, catalogue);
    if (!standsOnTable(def.pieces).ok) throw new RangeError(def.id + " 重心超出底面");
    const bounds = stats.bounds!;
    return {
      model,
      category: "desk",
      series: "F",
      style: def.style,
      variant: "v10-util",
      family: def.id,
      variantLabel: def.size,
      size: def.size,
      ...(def.cavityCm ? { cavityCm: def.cavityCm } : {}),
      width: bounds.maxX - bounds.minX + 1,
      depth: bounds.maxZ - bounds.minZ + 1,
      maxPieces: 30,
      features: { utility: true, storageKind: def.category, usage: def.usage },
    };
  });
}
