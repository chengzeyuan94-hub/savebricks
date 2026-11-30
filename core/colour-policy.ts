// Region semantics for the published library. Placement coordinates and designer colours are immutable.
// A fixed region keeps each design colour. A flexible region can keep its original
// scheme or choose one replacement colour for all its moulds.
import parts from "../catalog/parts.json";
import { rotatedSize } from "./geometry";
import type { Placement } from "./types";

export interface ColourPolicy {
  regions: Record<string, { colourImportant: boolean }>;
  /** Same shape and order as model.placements (including the first step). */
  placementRegions: string[][];
}

export interface ColourPolicySource {
  id: string;
  category?: string;
  style?: string;
  series?: string;
  width?: number;
  depth?: number;
  wallThickness?: number;
  features?: Record<string, number | string | boolean | number[] | string[]>;
  placements: Placement[][];
}

interface Decision { group: string; colourImportant: boolean; reason: string }
const fixed = (group: string, reason: string): Decision => ({ group, colourImportant: true, reason });
const flexible = (group: string, reason: string): Decision => ({ group, colourImportant: false, reason });

// Only unnamed series E sources need individual review. A model's design colours identify its
// authored zones, never the colours a family must own. Where one swatch served multiple roles,
// the geometry overrides below identify the role before applying this map.
interface UnnamedReview { byColour: Record<number, string>; note: string }
export const unnamedReviews: Record<string, UnnamedReview> = {
  "mini-duckling-seven": { byColour: { 0: "eye", 14: "body", 25: "beak" }, note: "喙口和双眼有辨识作用，鸭身整组可换。" },
  "mini-tortoise-eight": { byColour: { 0: "eye", 2: "shell", 27: "body" }, note: "眼保色；隆起的龟壳与身体各自可以换色。" },
  "mini-toadstool-five": { byColour: { 2: "ground", 4: "scarlet-cap", 15: "dot", 19: "stem" }, note: "红伞白点是命名特征，柄和底可换。" },
  "mini-car-six": { byColour: { 0: "wheels", 4: "body", 322: "glass" }, note: "车身、轮位和车窗各组可换，轮廓由位置表达。" },
  "mini-rocket-eight": { byColour: { 4: "fin", 15: "body", 322: "band" }, note: "舷窗带保色，红色箭翼与箭头按高度分开，可分别替换。" },
  "mini-fir-six": { byColour: { 2: "canopy", 19: "ground", 27: "canopy", 70: "trunk" }, note: "松树靠分层外形辨认，双色树冠归一组，树干单列。" },
  "mini-dinghy-five": { byColour: { 1: "hull", 4: "red-sail", 14: "flag", 15: "deck" }, note: "小红帆的红色帆面保色，船体和旗单列。" },
  "mini-bench-four": { byColour: { 19: "seat", 70: "backrest", 72: "feet" }, note: "椅面、背板和支脚的颜色均可替换。" },
  "giraffe-mvp": { byColour: { 0: "eye", 14: "body", 19: "muzzle", 70: "spot" }, note: "眼和斑纹保色，棕色蹄、角按高度与斑点区分。" },
  "rabbit-mvp": { byColour: { 0: "eye", 15: "body", 29: "nose" }, note: "粉色鼻尖和耳内衬、黑眼保色；白色身体可以整组换色。" },
  "dog-mvp": { byColour: { 0: "eye", 4: "collar", 15: "tail-tip", 19: "body", 70: "ear" }, note: "用层高从黑件中分出鼻和眼，从棕件中分出尾巴和垂耳。" },
  "snail-mvp": { byColour: { 0: "eye", 14: "shell-pattern", 25: "shell-pattern", 27: "body" }, note: "橙黄旋纹和黑眼保色，蜗牛身体整组可换。" },
  "elephant-mvp": { byColour: { 0: "eye", 71: "body", 72: "ear" }, note: "黑眼保色；灰色长鼻以外形辨认，鼻根支撑和双耳可以换色。" },
  "turtle-mvp": { byColour: { 0: "eye", 2: "shell-pattern", 27: "body" }, note: "壳的深色条带和最高处浅色壳心共同构成花纹，身体可换。" },
  "plane-mvp": { byColour: { 1: "wing-stripe", 4: "fin", 15: "body", 73: "blue-wing", 322: "glass" }, note: "蓝翼和两侧翼标保色，机身、尾翼及座舱可换。" },
  "sailboat-mvp": { byColour: { 1: "hull", 4: "flag", 15: "sail", 19: "hull", 70: "mast" }, note: "白帆由三角形表达；下方同色平台按高度归甲板。" },
  "submarine-mvp": { byColour: { 14: "hull", 71: "periscope", 72: "periscope", 322: "window" }, note: "舷窗和潜望镜由位置区分；黄色是艇身的示例配色。" },
  "rocket-mvp": { byColour: { 1: "band", 4: "red-fin", 15: "body", 72: "base" }, note: "红翼和蓝色环带保色；高处红色箭头按层高单列为可换。" },
  "handful-armchair": { byColour: { 2: "upholstery", 14: "arm-tips", 27: "upholstery", 70: "feet" }, note: "双色软包归一组；扶手装饰和支脚可以另选颜色。" },
  "handful-goal": { byColour: { 2: "ground", 4: "flag", 14: "ball", 15: "frame", 27: "ground" }, note: "门框、草地、球和旗按结构分开，球和旗没有指定信号含义。" },
  "handful-canal-boat": { byColour: { 0: "funnel", 1: "hull", 4: "funnel", 15: "cabin", 19: "bench", 322: "roof" }, note: "白色底层是甲板，高处是舱，双色烟囱可整组换色。" },
  "handful-piano": { byColour: { 0: "case", 15: "keys-white", 19: "stand", 70: "feet" }, note: "按零件和层高把黑白琴键从同色琴身与乐谱架中独立出来保色。" },
  "handful-desk-lamp": { byColour: { 14: "bulb", 15: "bulb", 25: "switch", 73: "arm", 322: "arm" }, note: "黄白灯芯保色；灯座、灯臂和开关各可换色。" },
  "handful-fruit-stall": { byColour: { 4: "awning-pattern", 14: "fruit", 15: "awning-pattern", 19: "counter", 25: "counter", 70: "post" }, note: "红白彩棚和红黄水果保色，摊面、立柱和底板可换。" },
  "handful-castle-gate": { byColour: { 19: "ground", 71: "wall", 72: "roof" }, note: "底板、城墙、屋顶三组由几何界定，均可换色。" },
};

function unnamedGroup(id: string, p: Placement, review: UnnamedReview): string | undefined {
  const c = p.colour, h = p.layer;
  switch (id) {
    case "mini-rocket-eight": if (c === 4 && h >= 8) return "rocket-tip"; break;
    case "giraffe-mvp": if (c === 70 && h === 0) return "hoof"; if (c === 70 && h === 24) return "horn"; break;
    case "rabbit-mvp": if (c === 29 && h === 16) return "ear-tip"; break;
    case "dog-mvp": if (c === 0 && h === 8) return "nose"; if (c === 70 && h === 6) return "tail"; break;
    case "elephant-mvp": if (c === 72 && h === 0) return "trunk-support"; break;
    case "turtle-mvp": if (c === 27 && h === 8) return "shell-pattern"; break;
    case "plane-mvp": if (c === 1 && h === 1) return "body"; break;
    case "sailboat-mvp": if (c === 15 && h === 4) return "deck"; break;
    case "submarine-mvp": if (c === 72 && h === 0) return "base"; break;
    case "rocket-mvp": if (c === 4 && h >= 11) return "rocket-tip"; break;
    case "handful-canal-boat": if (c === 15 && h === 1) return "deck"; break;
    case "handful-piano":
      if (c === 0 && h === 5) return "keys-black";
      if (c === 15 && h === 8) return "music-sheet";
      break;
    case "handful-desk-lamp": if (h <= 1 && c !== 25) return "base"; break;
    case "handful-fruit-stall": if (h === 5) return "fruit"; if (h === 0) return "base"; break;
  }
  return c === "any" ? undefined : review.byColour[c];
}

const exact = new Set((
  "eye mouth beak nose teeth face ear-tip heart dot spot shell-pattern band rind flesh seed " +
  "tomato cheese lettuce patty apple berry flame fruit scarlet-cap red-sail red-fin blue-wing wing-stripe " +
  "keys-black keys-white bulb awning-pattern " +
  "lantern-body panda-band panda-ear pepperoni salmon nori rice wasabi ginger toast crust buckle gem steam screen " +
  "bar-red bar-orange bar-yellow bar-lime bar-azure bar-blue " +
  "egg yolk pearl moon ornament stamp cake solar"
).split(" "));

// A name ending with a designer colour (e.g. roof-red or ladder-brown) is not itself a colour restriction.
// This inventory includes the neutral nouns from both the original models and the generated display families.
const ordinary = new Set((
  "antenna arm arms backrest backdrop backing base basket battlement belly bench blanket body box branch " +
  "branches bud bulbs bun buoy button cabin cactus candle canopy cap caps case centre chair chimney collar cone " +
  "corners cream cross-shelf crown curtain-folds curtain-ties curtains cushion deck deck-bridge dish display-deck door " +
  "dough ear eaves engine feet fin flag floor flower foot fork frame funnel gable gallery glass grass ground hat head " +
  "header hoof horn hull icing jamb ladder lamp leaf leaf-top leaves leg light lintel lower-slat mast mattress mullion " +
  "mullions muzzle periscope petal pier plinth pole pollen post pot pumpkin rail ribbon ridge rim rock rocket-tip roof " +
  "rope rotor sail sapling sapling-foliage sapling-tip scarf scoop seat shelf shell shutters sill skid slit snow sofa " +
  "soil sponge sponge2 stalks star stem stone table tail tail-tip tent top transom treads tree treetop trunk trunk-support " +
  "uprights valance wall water wheels window windowsill wing wood arm-tips upholstery ball music-sheet stand switch counter " +
  "standing-tile hedge pillar arch brace posts claw tassel tentacle beam grill tray planet ring cowcatcher boiler mallet cup handle " +
  "cloud bush plaque cornice sun art marquee merlon spire bulkhead buttress beacon whisker tower column corbel balcony turret portal pedestal step trim accent ledge divider slot hook clip crest " +
  "anchor camera guitar drum cymbal trumpet horn hoop backboard pin ball bowling dumbbell mat dial console clock sand log rainbow disc"
).split(" "));

const footprints = new Map(parts.parts.map(part => [part.id, part]));
const cupRims: Record<string, number[]> = {
  "desk-pen-cups-7x4-3-5": [15, 14],
  "desk-pen-cups-10x6-2-4-6": [14, 25, 15],
  "desk-pen-cups-8x8-3-4-6": [322, 15, 15],
};

function cupRim(source: ColourPolicySource, p: Placement, w: number, d: number): Decision | undefined {
  const f = source.features;
  if (!f || !cupRims[source.id]) return;
  const xs = f.cupX, zs = f.cupZ, ws = f.cupWidthsStuds, ds = f.cupDepthsStuds, hs = f.cupHeightsBricks;
  if (![xs,zs,ws,ds,hs].every(Array.isArray)) throw new Error("笔筒缺少逐格内腔尺寸：" + source.id);
  for (const [i, colour] of cupRims[source.id].entries()) {
    const x = Number((xs as number[])[i]), z = Number((zs as number[])[i]);
    const right = x + Number((ws as number[])[i]), back = z + Number((ds as number[])[i]);
    if (colour !== p.colour || p.layer !== 1 + (Number((hs as number[])[i]) - 1) * 3) continue;
    const alongX = (p.z + d === z || p.z === back) && p.x < right && p.x + w > x;
    const alongZ = (p.x + w === x || p.x === right) && p.z < back && p.z + d > z;
    if (!alongX && !alongZ) continue;
    if (source.id === "desk-pen-cups-10x6-2-4-6") return fixed("rim-" + i, "三个筒口的黄、橙、白阶梯是彩笔塔的命名花纹");
    if (source.id === "desk-pen-cups-8x8-3-4-6") return fixed("rim-" + i, "筒口的冰蓝与高处白色雪顶共同组成雪峰花纹");
    return flexible("rim-" + i, "双塔笔筒的筒沿各成一组，造型由双塔高度区分");
  }
}

function wallDecision(source: ColourPolicySource, p: Placement, region: string): Decision {
  const { category, style } = source;
  const raised = source.placements.flat().filter(tile => tile.layer > 0);
  if ((style === "stripe" || (style === "tray" && source.features?.plateWall === true)) &&
      raised.some(tile => tile.colour !== p.colour))
    return fixed(region, "多层不同颜色的连续横条共同组成侧壁花纹");
  if (category === "box" && style === "bond" && raised.some(tile => tile.layer === p.layer && tile.colour !== p.colour))
    return fixed(region, "同一墙层里交错出现的多色砖块组成彩格");
  const part = footprints.get(p.part);
  if (!part || !source.width || !source.depth) throw new Error("收纳墙零件或尺寸缺失：" + source.id);
  const [w, d] = rotatedSize(part.w, part.d, p.rot);
  if (style === "pen-cups") {
    const rim = cupRim(source, p, w, d);
    if (rim) return rim;
  }
  const t = source.wallThickness ?? 1;
  const inside = p.x + w > t && p.z + d > t && p.x < source.width - t && p.z < source.depth - t;
  return flexible(inside ? "divider" : "wall", "按旋转后整块占地分外墙和隔板，结构用料各组可统一换色");
}

const namedColourSuffix = /-(black|red|blue|green|yellow|orange|white|brown|tan|lgrey|dgrey|dred|azure|pink|lime|mblue)$/;
export function colourDecision(source: ColourPolicySource, p: Placement): Decision {
  const { id, style, category } = source;
  let region = p.region;
  const manual = !region ? unnamedReviews[id] : undefined;
  if (manual) region = unnamedGroup(id, p, manual);
  if (!region) throw new Error(`待裁定未命名部位：${id} / ${p.part} / ${p.colour}`);

  if (category === "mosaic" || source.series === "A") {
    if (region === "picture") return fixed(region, "图案前景与底色均决定像素轮廓");
    if (region === "backing") return flexible(region, "图案下方的承托板可整组换色");
  }
  if (/^colour-\d+$/.test(region) && (category === "box" || category === "desk")) {
    if (p.layer === 0) return flexible("floor", "底板由层高识别，底色可统一替换");
    if (category === "box" || style === "tray" || style === "pen-cups") return wallDecision(source, p, region);
    if (style === "phone") return flexible(p.z === 0 ? "front-stop" : "backrest", "挡条与阶梯靠背分别按实际位置分组");
    if (style === "cable") return flexible(p.layer === 1 ? "floor" : p.layer === 2 ? "posts" : "caps", "底板、立柱和柱帽各自由位置识别，柱帽示例配色可替换");
    if (style === "pen-rest") return flexible(p.layer === 1 ? "seat" : "posts", "横梁和用于定位的桩脚可各自统一换色");
    throw new Error("待裁定桌面部位：" + id + " / " + region);
  }

  if (category === "base" && style === "stairs" && /^step-\d+$/.test(region))
    return fixed(region, "彩虹台阶的阶面配色组成彩虹花纹");
  if (category === "base" && style === "podium" && /^place-\d+$/.test(region))
    return fixed(region, "金银铜配色表示领奖位次");
  if (id === "base-stage-6x4" && ["curtains", "curtain-folds", "valance", "backdrop"].includes(region))
    return fixed(region, "红幕是本款舞台明确命名的部位");
  if (id === "traffic-light" && ["red", "amber", "green"].includes(region))
    return fixed(region, "灯色表示停车、等待和通行");
  if (/^(stripe-[wr]|shell-[oy]|balloon-[ab]|funnel-(red|black)|sprinkle-\w+|fruit-\w+|gem-\w+)$/.test(region))
    return fixed(region, "条带、壳纹、宝石或多色装饰中的各色用于区别花纹或装饰");
  if (id === "rocket" && region === "nose") return flexible(region, "此处是火箭锥顶，属于外形结构");
  if (id === "penguin" && region === "belly") return fixed(region, "白肚皮是企鹅的对比斑纹");
  if (id === "pumpkin" && region === "pumpkin") return fixed(region, "灯笼的橙色果皮和镂空表情共同标识南瓜");
  if (exact.has(region)) return fixed(region, manual?.note ?? "面部、食材、信号或主题标志承载辨识含义");

  const noun = region.replace(namedColourSuffix, "");
  if (ordinary.has(noun) || /^(back|riser|petals)-\d+$/.test(region))
    return flexible(noun === "body" ? "body" : region, manual?.note ?? "形状或位置承担识别作用，同一组可统一换色");
  throw new Error(`待裁定颜色区域：${id} / ${region}`);
}

export function createColourPolicy(source: ColourPolicySource): ColourPolicy {
  const regions: ColourPolicy["regions"] = {};
  const placementRegions = source.placements.map(step => step.map(p => {
    const decision = colourDecision(source, p);
    if (decision.colourImportant && p.colour === "any") throw new Error(`保色部位缺少设计色：${source.id} / ${decision.group}`);
    const previous = regions[decision.group];
    if (previous && previous.colourImportant !== decision.colourImportant) throw new Error(`同组规则冲突：${source.id} / ${decision.group}`);
    regions[decision.group] = { colourImportant: decision.colourImportant };
    return decision.group;
  }));
  return { regions, placementRegions };
}
