// Fixed model library designs (original). Front = -Z, left = -X; layer in plates (brick = 3).
import { C, p, reg, type Design } from "./lib";

const { black: K, blue: BL, green: G, red: R, yellow: Y, white: W, tan: TN, orange: O, lime: LI, pink: PK, brown: BR,
  lgrey: LG, dgrey: DG, mblue: MB, azure: AZ } = C;

export const designs: Design[] = [];
const add = (id: string, name: string, theme: string, pieces: ReturnType<typeof p>[][] | ReturnType<typeof p>[]) =>
  designs.push({ id, name, theme, pieces: (pieces as any[]).flat() });

// ───────────────────────── 动物 ─────────────────────────

// 小黄鸭: faces -x; orange beak plate sticks out under the head, tail slope rises at the back.
add("duck-small", "小黄鸭", "动物", [
  reg("feet", [p("P24", O, 0, 0, 0, "x")]),
  reg("body", [p("B24", Y, 0, 0, 1, "x"), p("P12", Y, 1, 0, 4, "z"), p("S22", Y, 2, 0, 4, "-x"),
    p("B22", Y, 0, 0, 5), p("T12", Y, 1, 0, 8, "z")]),
  reg("beak", [p("P22", O, -1, 0, 4)]),
  reg("eye", [p("R11", K, 0, 0, 8), p("R11", K, 0, 1, 8)]),
]);

// 小猪: faces -x, snout on a 2×3 plate, cheese-slope ears.
add("pig", "小猪", "动物", [
  reg("body", [p("B12", PK, 0, 0, 0, "z"), p("B12", PK, 3, 0, 0, "z"), p("B24", PK, 0, 0, 3, "x"),
    p("P23", PK, -2, 0, 6, "x"), p("B22", PK, -1, 0, 7), p("P12", PK, -2, 0, 7, "z"), p("T12", PK, -2, 0, 8, "z"),
    p("C11", PK, 0, 0, 10, "-x"), p("C11", PK, 0, 1, 10, "-x"), p("T22", PK, 1, 0, 6), p("T12", PK, 3, 0, 6, "z")]),
  reg("eye", [p("R11", K, -1, 0, 10), p("R11", K, -1, 1, 10)]),
]);

// 小猫: sits facing -z; orange with white chest, pointed ears (brick + cheese), green eyes, tail at the side.
add("cat", "小猫", "动物", [
  reg("body", [p("B24", O, 0, 0, 0, "x"), p("B11", O, 0, 0, 3), p("B11", O, 3, 0, 3), p("B11", O, 0, 1, 3), p("B14", O, 1, 1, 3, "x"),
    p("B24", O, 0, 0, 6, "x"), p("B11", O, 0, 1, 9), p("B11", O, 3, 1, 9), p("C11", O, 0, 1, 12, "-x"), p("C11", O, 3, 1, 12, "+x"),
    p("T12", O, 1, 1, 9, "x"), p("T11", O, 0, 0, 9), p("T11", O, 3, 0, 9)]),
  reg("chest", [p("B12", W, 1, 0, 3, "x")]),
  reg("tail", [p("B11", O, 4, 1, 0), p("RB1", O, 4, 1, 6)]),
  reg("eye", [p("R11", G, 1, 0, 9), p("R11", G, 2, 0, 9)]),
]);

// 小狗: four legs, red collar, neck up to a head with a snout, black nose, brown floppy ears, tail up.
add("dog", "小狗", "动物", [
  reg("body", [p("B11", TN, 0, 0, 0), p("B11", TN, 0, 1, 0), p("B11", TN, 3, 0, 0), p("B11", TN, 3, 1, 0), p("B24", TN, 0, 0, 3, "x"),
    p("T22", TN, 1, 0, 6), p("S12", TN, 3, 0, 6, "-x"), p("B12", TN, 0, 0, 7, "z"), p("P23", TN, -2, 0, 10, "x"), p("B22", TN, -1, 0, 11),
    p("P12", TN, -2, 0, 11, "z")]),
  reg("collar", [p("P12", R, 0, 0, 6, "z")]),
  reg("tail-tip", [p("R11", W, 4, 0, 9)]),
  reg("nose", [p("T12", K, -2, 0, 12, "z")]),
  reg("ear", [p("C11", BR, 0, 0, 14, "-z"), p("C11", BR, 0, 1, 14, "+z")]),
  reg("eye", [p("R11", K, -1, 0, 14), p("R11", K, -1, 1, 14)]),
]);

// 企鹅: tall black body, white belly, orange feet and beak plate, white eyes.
add("penguin", "企鹅", "动物", [
  reg("feet", [p("P23", O, 0, -1, 0, "z"), p("P23", O, 2, -1, 0, "z")]),
  reg("body", [p("B11", K, 0, 0, 1), p("B11", K, 3, 0, 1), p("B14", K, 0, 1, 1, "x"),
    p("B11", K, 0, 0, 4), p("B11", K, 3, 0, 4), p("B14", K, 0, 1, 4, "x"), p("B24", K, 0, 0, 7, "x"),
    p("P12", K, 1, 1, 10, "x"), p("B22", K, 1, 0, 11)]),
  reg("belly", [p("B12", W, 1, 0, 1, "x"), p("B12", W, 1, 0, 4, "x")]),
  reg("beak", [p("P22", O, 1, -1, 10)]),
  reg("eye", [p("R11", W, 1, 0, 14), p("R11", W, 2, 0, 14)]),
]);

// 小鱼: side-view fish on a blue stand with two posts: round belly, white stripes, black eye on
// both sides, top fin and a tail fin that fans out.
add("fish", "小鱼", "动物", [
  reg("stand", [p("P28", MB, 1, 0, 0, "x"), p("B22", MB, 3, 0, 1), p("B12", MB, 8, 0, 1, "z"), p("B12", MB, 8, 0, 4, "z")]),
  reg("body", [p("I22", O, 2, 0, 4, "-x"), p("I22", O, 4, 0, 4, "+x"), p("I22", O, 1, 0, 7, "-x"), p("I22", O, 5, 0, 7, "+x"),
    p("P28", O, 1, 0, 10, "x"), p("C12", O, 1, 0, 11, "-x"), p("C12", O, 2, 0, 14, "-x"), p("CU2", O, 5, 0, 11, "+x")]),
  reg("stripe", [p("B22", W, 3, 0, 7), p("B22", W, 3, 0, 11)]),
  reg("eye", [p("B11", K, 2, 0, 11), p("B11", K, 2, 1, 11)]),
  reg("fin", [p("S22", O, 3, 0, 14, "+x"), p("I22", O, 7, 0, 7, "-x"), p("S22", O, 7, 0, 11, "-x")]),
]);

// 小鸟: blue bird on a branch: orange legs, light-blue wings sticking out, raised tail,
// tall round head with a yellow beak and black eyes.
add("bird", "小鸟", "动物", [
  reg("branch", [p("P26", BR, -1, 0, 0, "x")]),
  reg("leg", [p("RB1", O, 1, 0, 1), p("RB1", O, 1, 1, 1)]),
  reg("body", [p("B24", BL, 0, 0, 4, "x"), p("P23", BL, 3, 0, 7, "x"), p("B22", BL, -1, 0, 8), p("B22", BL, -1, 0, 11),
    p("CU2", BL, 1, 0, 8, "+x"), p("S22", BL, 4, 0, 8, "-x"), p("T12", BL, 0, 0, 14, "z")]),
  reg("wing", [p("P24", MB, 1, -1, 7, "z")]),
  reg("beak", [p("P23", Y, -2, 0, 7, "x"), p("C12", Y, -2, 0, 8, "-x")]),
  reg("eye", [p("R11", K, -1, 0, 14), p("R11", K, -1, 1, 14)]),
]);

// 蜗牛: long lime body with two tall eye stalks, tall round shell in orange / yellow rings.
add("snail", "蜗牛", "动物", [
  reg("body", [p("P28", LI, 0, 0, 0, "x"), p("B12", LI, 0, 0, 1, "z"), p("B12", LI, 1, 0, 1, "z"), p("C12", LI, 7, 0, 1, "+x"),
    p("RB1", LI, 0, 0, 4), p("RB1", LI, 0, 1, 4), p("RB1", LI, 0, 0, 7), p("RB1", LI, 0, 1, 7)]),
  reg("eye", [p("R11", K, 0, 0, 10), p("R11", K, 0, 1, 10)]),
  reg("shell-o", [p("B24", O, 2, 0, 1, "x"), p("B12", O, 1, 0, 7, "z"), p("B24", O, 2, 0, 7, "x"), p("B12", O, 6, 0, 7, "z"),
    p("C12", O, 3, 0, 13, "-x"), p("C12", O, 4, 0, 13, "+x")]),
  reg("shell-y", [p("I22", Y, 1, 0, 4, "-x"), p("B22", Y, 3, 0, 4), p("I22", Y, 5, 0, 4, "+x"),
    p("CU2", Y, 1, 0, 10, "-x"), p("B22", Y, 3, 0, 10), p("CU2", Y, 5, 0, 10, "+x")]),
]);

// 乌龟: lime legs/head, green domed shell, faces -z.
add("turtle", "乌龟", "动物", [
  reg("body", [p("P11", LI, 0, -1, 0), p("P11", LI, 3, -1, 0), p("P11", LI, 0, 3, 0), p("P11", LI, 3, 3, 0),
    p("P26", LI, 0, -2, 1, "z"), p("P26", LI, 2, -2, 1, "z"), p("B12", LI, 1, -2, 2, "x")]),
  reg("eye", [p("R11", K, 1, -2, 5), p("R11", K, 2, -2, 5)]),
  reg("shell", [p("B24", G, 0, 0, 2, "x"), p("B24", G, 0, 2, 2, "x"),
    p("CU2", G, 1, 0, 5, "-z"), p("CU2", G, 1, 2, 5, "+z"),
    p("C12", G, 0, 0, 5, "-x"), p("C12", G, 0, 2, 5, "-x"), p("C12", G, 3, 0, 5, "+x"), p("C12", G, 3, 2, 5, "+x")]),
]);

// 小兔: sits facing -z: big feet, round-ish white body, round tail, head with eyes and pink nose,
// two tall ears with pink tips.
add("rabbit", "小兔", "动物", [
  reg("body", [p("P24", W, 0, -1, 0, "z"), p("P24", W, 2, -1, 0, "z"), p("B24", W, 0, 0, 1, "x"), p("B14", W, 0, 2, 1, "x"),
    p("B22", W, 1, 0, 4), p("C12", W, 0, 0, 4, "-x"), p("C12", W, 3, 0, 4, "+x"), p("C11", W, 0, 2, 4, "-x"), p("C11", W, 3, 2, 4, "+x"),
    p("B24", W, 0, 0, 7, "x"), p("B11", W, 0, 1, 10), p("B11", W, 3, 1, 10), p("B11", W, 0, 1, 13), p("B11", W, 3, 1, 13),
    p("T12", W, 1, 1, 10, "x")]),
  reg("tail", [p("R22", W, 1, 2, 4)]),
  reg("ear-tip", [p("C11", PK, 0, 1, 16, "-z"), p("C11", PK, 3, 1, 16, "-z")]),
  reg("eye", [p("R11", K, 0, 0, 10), p("R11", K, 3, 0, 10)]),
  reg("nose", [p("T12", PK, 1, 0, 10, "x")]),
]);

// 长颈鹿: yellow with brown spots and hooves, long neck at the front (-x).
add("giraffe", "长颈鹿", "动物", [
  reg("hoof", [p("P12", BR, 0, 0, 0, "z"), p("P12", BR, 3, 0, 0, "z")]),
  reg("body", [p("B12", Y, 0, 0, 1, "z"), p("B12", Y, 3, 0, 1, "z"), p("B12", Y, 0, 0, 4, "z"), p("B12", Y, 3, 0, 4, "z"),
    p("B24", Y, 0, 0, 7, "x"), p("B12", Y, 0, 0, 10, "z"), p("B12", Y, 0, 0, 13, "z"), p("B12", Y, 0, 0, 16, "z"), p("P22", Y, -1, 0, 19),
    p("B12", Y, 0, 0, 20, "z")]),
  reg("spot", [p("R11", BR, 1, 0, 10), p("R11", BR, 2, 1, 10), p("R11", BR, 3, 0, 10), p("R11", BR, 1, 1, 10), p("R11", BR, 3, 1, 10)]),
  reg("eye", [p("R11", K, -1, 0, 20), p("R11", K, -1, 1, 20)]),
  reg("horn", [p("RB1", BR, 0, 0, 23), p("RB1", BR, 0, 1, 23)]),
]);

// 大象: grey, trunk to the ground, big ear plate.
add("elephant", "大象", "动物", [
  reg("body", [p("B12", LG, 0, 0, 0, "z"), p("B12", LG, 3, 0, 0, "z"), p("RB1", LG, -1, 0, 0), p("RB1", LG, -1, 0, 3),
    p("B24", LG, 0, 0, 3, "x"), p("B22", LG, -1, 0, 6), p("B22", LG, 1, 0, 6), p("B12", LG, 3, 0, 6, "z")]),
  reg("ear", [p("P24", LG, -1, -1, 9, "z")]),
  reg("eye", [p("R11", K, -1, 0, 10), p("R11", K, -1, 1, 10)]),
]);

// 螃蟹: red, two claws reaching forward with V pincers, eyes on stalks.
add("crab", "螃蟹", "动物", [
  reg("body", [p("B24", R, 1, 1, 0, "x"), p("P24", R, 0, -1, 3, "z"), p("P24", R, 4, -1, 3, "z"), p("P22", R, 2, 1, 3),
    p("C11", R, 0, -1, 4, "-x"), p("C11", R, 1, -1, 4, "+x"), p("C11", R, 4, -1, 4, "-x"), p("C11", R, 5, -1, 4, "+x"),
    p("RB1", R, 2, 1, 4), p("RB1", R, 3, 1, 4)]),
  reg("eye", [p("R11", K, 2, 1, 7), p("R11", K, 3, 1, 7)]),
]);

// ───────────────────────── 建筑 ─────────────────────────

// 小房子: white walls, brown door, red gable roof.
add("house-small", "小房子", "建筑", [
  reg("ground", [p("P24", G, 0, 0, 0, "z"), p("P24", G, 2, 0, 0, "z")]),
  reg("wall", [p("B11", W, 0, 0, 1), p("B11", W, 3, 0, 1), p("B14", W, 0, 3, 1, "x"), p("B12", W, 0, 1, 1, "z"), p("B12", W, 3, 1, 1, "z"),
    p("B14", W, 0, 0, 4, "z"), p("B14", W, 3, 0, 4, "z"), p("B12", W, 1, 3, 4, "x")]),
  reg("door", [p("B12", BR, 1, 0, 1, "x"), p("B12", BR, 1, 0, 4, "x")]),
  reg("roof", [p("S22", R, 0, 0, 7, "-z"), p("S22", R, 2, 0, 7, "-z"), p("S22", R, 0, 2, 7, "+z"), p("S22", R, 2, 2, 7, "+z"),
    p("T12", R, 0, 1, 10, "x"), p("T11", R, 2, 1, 10), p("T12", R, 0, 2, 10, "x"), p("T11", R, 2, 2, 10)]),
  reg("chimney", [p("B12", DG, 3, 1, 10, "z"), p("B12", DG, 3, 1, 13, "z")]),
]);

// 灯塔: red/white round tower on grey rocks, yellow lamp, red cap.
add("lighthouse", "灯塔", "建筑", [
  reg("rock", [p("P44", DG, 0, 0, 0), p("B12", DG, 0, 0, 1, "x"), p("C12", DG, 2, 0, 1, "-z"), p("C12", DG, 3, 1, 1, "+x"),
    p("B12", DG, 2, 3, 1, "x"), p("C11", DG, 0, 3, 1, "-x"), p("C12", DG, 0, 1, 1, "-x")]),
  reg("stripe-w", [p("RB2", W, 1, 1, 1), p("RB2", W, 1, 1, 7), p("RB2", W, 1, 1, 13)]),
  reg("stripe-r", [p("RB2", R, 1, 1, 4), p("RB2", R, 1, 1, 10), p("RB2", R, 1, 1, 16)]),
  reg("gallery", [p("R22", K, 1, 1, 19)]),
  reg("lamp", [p("RB1", Y, 1, 1, 20), p("RB1", Y, 2, 1, 20), p("RB1", Y, 1, 2, 20), p("RB1", Y, 2, 2, 20)]),
  reg("cap", [p("R22", R, 1, 1, 23), p("CONE", R, 1, 1, 24)]),
]);

// 城堡塔: grey tower with door, window and battlements.
add("castle-tower", "城堡塔", "建筑", [
  reg("ground", [p("P44", G, 0, 0, 0)]),
  reg("wall", [p("B11", LG, 0, 0, 1), p("B11", LG, 3, 0, 1), p("B14", LG, 0, 1, 1, "x"), p("B24", LG, 0, 2, 1, "x"),
    p("B24", LG, 0, 0, 4, "z"), p("B24", LG, 2, 0, 4, "z"),
    p("B11", LG, 0, 0, 7), p("B11", LG, 3, 0, 7), p("B14", LG, 0, 1, 7, "x"), p("B24", LG, 0, 2, 7, "x"),
    p("P44", LG, 0, 0, 10)]),
  reg("door", [p("B12", BR, 1, 0, 1, "x")]),
  reg("window", [p("B12", K, 1, 0, 7, "x")]),
  reg("battlement", [p("B11", LG, 0, 0, 11), p("B11", LG, 3, 0, 11), p("B11", LG, 0, 3, 11), p("B11", LG, 3, 3, 11),
    p("B11", LG, 1, 0, 11), p("B11", LG, 3, 2, 11), p("B11", LG, 2, 3, 11), p("B11", LG, 0, 1, 11)]),
  reg("flag", [p("RB1", K, 1, 2, 11), p("RB1", K, 1, 2, 14), p("C11", R, 1, 2, 17, "+x")]),
]);

// 小桥: stone bridge with two arches, brown deck, red railings.
add("bridge", "小桥", "建筑", [
  reg("pier", [p("B12", LG, 0, 0, 0, "z"), p("B22", LG, 5, 0, 0), p("B12", LG, 11, 0, 0, "z"),
    p("I22", LG, 0, 0, 3, "+x"), p("I22", LG, 4, 0, 3, "-x"), p("I22", LG, 6, 0, 3, "+x"), p("I22", LG, 10, 0, 3, "-x")]),
  reg("deck", [p("P26", BR, 0, 0, 6, "x"), p("P26", BR, 6, 0, 6, "x")]),
  reg("rail", [p("RB1", R, 0, 0, 7), p("RB1", R, 0, 1, 7), p("RB1", R, 5, 0, 7), p("RB1", R, 5, 1, 7),
    p("RB1", R, 6, 0, 7), p("RB1", R, 6, 1, 7), p("RB1", R, 11, 0, 7), p("RB1", R, 11, 1, 7),
    p("P16", R, 0, 0, 10, "x"), p("P16", R, 0, 1, 10, "x"), p("P16", R, 6, 0, 10, "x"), p("P16", R, 6, 1, 10, "x")]),
]);

// 水井: grey stone ring around blue water, brown posts, red roof.
add("well", "水井", "建筑", [
  reg("water", [p("P24", BL, 0, 0, 0, "z"), p("P24", BL, 2, 0, 0, "z")]),
  reg("stone", [p("B14", LG, 0, 0, 1, "x"), p("B14", LG, 0, 3, 1, "x"), p("B12", LG, 0, 1, 1, "z"), p("B12", LG, 3, 1, 1, "z"),
    p("B14", LG, 0, 0, 4, "z"), p("B14", LG, 3, 0, 4, "z"), p("B12", LG, 1, 0, 4, "x"), p("B12", LG, 1, 3, 4, "x")]),
  reg("post", [p("B11", BR, 0, 1, 7), p("B11", BR, 3, 1, 7), p("B11", BR, 0, 1, 10), p("B11", BR, 3, 1, 10)]),
  reg("roof", [p("P24", R, 0, 1, 13, "x"), p("S22", R, 0, 1, 14, "-x"), p("S22", R, 2, 1, 14, "+x")]),
]);

// 金字塔: stepped tan pyramid.
add("pyramid", "金字塔", "建筑", [
  reg("stone", [p("P26", TN, 0, 0, 0, "z"), p("P26", TN, 2, 0, 0, "z"), p("P26", TN, 4, 0, 0, "z"),
    p("B24", TN, 0, 0, 1, "x"), p("B22", TN, 4, 0, 1), p("B22", TN, 0, 2, 1), p("B24", TN, 2, 2, 1, "x"),
    p("B24", TN, 0, 4, 1, "x"), p("B22", TN, 4, 4, 1),
    p("B24", TN, 1, 1, 4, "z"), p("B24", TN, 3, 1, 4, "z"), p("B22", TN, 2, 2, 7)]),
  reg("top", [p("C11", Y, 2, 2, 10, "-x"), p("C11", Y, 3, 2, 10, "-z"), p("C11", Y, 3, 3, 10, "+x"), p("C11", Y, 2, 3, 10, "+z")]),
]);

// 帐篷: orange tent with a black door on the front, on green grass.
add("tent", "帐篷", "建筑", [
  reg("grass", [p("P24", G, 0, 0, 0, "z"), p("P24", G, 2, 0, 0, "z")]),
  reg("tent", [p("S12", O, 0, 0, 1, "-z"), p("S12", O, 3, 0, 1, "-z"), p("S22", O, 0, 2, 1, "+z"), p("S22", O, 2, 2, 1, "+z"),
    p("T14", O, 0, 1, 4, "x"), p("T14", O, 0, 2, 4, "x")]),
  reg("door", [p("S12", K, 1, 0, 1, "-z"), p("S12", K, 2, 0, 1, "-z")]),
]);

// ───────────────────────── 交通 ─────────────────────────

// 红绿灯: black head with red / yellow / green lights facing front.
add("traffic-light", "红绿灯", "交通", [
  reg("base", [p("P22", DG, 0, 0, 0)]),
  reg("pole", [p("B12", DG, 0, 0, 1, "z"), p("B12", DG, 0, 0, 4, "z")]),
  reg("case", [p("P12", K, 0, 0, 7, "z"), p("B11", K, 0, 1, 8), p("P12", K, 0, 0, 11, "z"), p("B11", K, 0, 1, 12),
    p("P12", K, 0, 0, 15, "z"), p("B11", K, 0, 1, 16), p("P12", K, 0, 0, 19, "z"), p("T12", K, 0, 0, 20, "z")]),
  reg("green", [p("B11", G, 0, 0, 8)]),
  reg("amber", [p("B11", Y, 0, 0, 12)]),
  reg("red", [p("B11", R, 0, 0, 16)]),
]);

// 小帆船: red hull, tan deck, white sail.
add("sailboat", "小帆船", "交通", [
  reg("hull", [p("I22", R, 0, 0, 0, "-x"), p("B24", R, 2, 0, 0, "x"), p("I22", R, 6, 0, 0, "+x")]),
  reg("deck", [p("P28", TN, 0, 0, 3, "x")]),
  reg("sail", [p("B24", W, 2, 0, 4, "x"), p("S22", W, 3, 0, 7, "-x"), p("B12", W, 5, 0, 7, "z"), p("S22", W, 4, 0, 10, "-x")]),
  reg("mast", [p("CONE", BR, 5, 0, 13)]),
  reg("flag", [p("C11", R, 5, 1, 13, "+x")]),
]);

// 小飞机: longer white fuselage, wide red wings, tail fin, grey engines.
add("plane", "小飞机", "交通", [
  reg("body", [p("I22", W, 0, 1, 0, "-x"), p("B24", W, 2, 1, 0, "x"), p("B24", W, 6, 1, 0, "x"), p("P24", W, 0, 1, 3, "x"),
    p("P12", W, 4, 1, 3, "z"), p("B23", W, 7, 1, 3, "x"), p("B22", W, 2, 1, 4)]),
  reg("glass", [p("S22", AZ, 0, 1, 4, "-x")]),
  reg("wing", [p("P28", R, 5, -2, 3, "z"), p("P24", R, 8, 0, 6, "z"), p("S22", R, 8, 1, 7, "-x")]),
  reg("engine", [p("RB1", DG, 5, -1, 4), p("RB1", DG, 5, 4, 4)]),
]);

// 火箭: white round body, red fins and nose.
add("rocket", "火箭", "交通", [
  reg("fin", [p("S22", R, -2, 0, 0, "-x"), p("S22", R, 2, 0, 0, "+x"), p("P24", R, -1, 0, 3, "x")]),
  reg("body", [p("RB2", W, 0, 0, 0), p("RB2", W, 0, 0, 4), p("RB2", W, 0, 0, 10)]),
  reg("band", [p("RB2", AZ, 0, 0, 7)]),
  reg("nose", [p("C11", R, 0, 0, 13, "-x"), p("C11", R, 1, 0, 13, "-z"), p("C11", R, 1, 1, 13, "+x"), p("C11", R, 0, 1, 13, "+z")]),
]);

// 潜水艇: long yellow hull, tower with periscope, azure portholes, front lights.
add("submarine", "潜水艇", "交通", [
  reg("hull", [p("I22", Y, 0, 0, 0, "-x"), p("B24", Y, 2, 0, 0, "x"), p("B24", Y, 6, 0, 0, "x"), p("I22", Y, 10, 0, 0, "+x"),
    p("P28", Y, 0, 0, 3, "x"), p("P24", Y, 8, 0, 3, "x"),
    p("S22", Y, 0, 0, 4, "-x"), p("B24", Y, 2, 0, 4, "x"), p("B24", Y, 6, 0, 4, "x"), p("S22", Y, 10, 0, 4, "+x"),
    p("B22", Y, 5, 0, 7), p("T12", Y, 5, 1, 10, "x")]),
  reg("window", [p("R11", AZ, 2, 0, 7), p("R11", AZ, 3, 0, 7), p("R11", AZ, 8, 0, 7), p("R11", AZ, 9, 0, 7)]),
  reg("light", [p("R11", W, 1, 0, 7), p("R11", W, 1, 1, 7)]),
  reg("periscope", [p("RB1", DG, 6, 0, 10), p("RB1", DG, 6, 0, 13)]),
]);

// 直升机: red cabin, azure windscreen, black rotor, grey skids.
add("helicopter", "直升机", "交通", [
  reg("skid", [p("P14", DG, 1, 0, 0, "x"), p("P14", DG, 1, 3, 0, "x"), p("P14", DG, 1, 0, 1, "z"), p("P14", DG, 4, 0, 1, "z")]),
  reg("body", [p("B24", R, 1, 1, 2, "x"), p("P26", R, 3, 1, 5, "x"), p("B22", R, 3, 1, 6), p("S12", R, 7, 1, 6, "-x")]),
  reg("glass", [p("S22", AZ, 1, 1, 5, "-x")]),
  reg("rotor", [p("P22", K, 3, 1, 9), p("P16", K, 1, 1, 10, "x")]),
]);

// 热气球: basket, ropes, striped balloon that widens and closes at the top.
add("balloon", "热气球", "交通", [
  reg("basket", [p("B22", BR, 1, 1, 0)]),
  reg("rope", [p("RB1", K, 1, 1, 3), p("RB1", K, 2, 1, 3), p("RB1", K, 1, 2, 3), p("RB1", K, 2, 2, 3)]),
  reg("balloon-a", [p("I22", R, 1, 0, 6, "-z"), p("I22", R, 1, 2, 6, "+z"), p("B24", R, 0, 0, 12, "x"), p("B24", R, 0, 2, 12, "x"),
    p("S22", R, 0, 0, 18, "-x"), p("S22", R, 2, 0, 18, "-z"), p("S22", R, 2, 2, 18, "+x"), p("S22", R, 0, 2, 18, "+z"), p("R22", R, 1, 1, 21)]),
  reg("balloon-b", [p("I22", Y, 0, 0, 9, "-x"), p("I22", Y, 0, 2, 9, "-x"), p("I22", Y, 2, 0, 9, "+x"), p("I22", Y, 2, 2, 9, "+x"),
    p("B24", Y, 0, 0, 15, "z"), p("B24", Y, 2, 0, 15, "z")]),
]);

// 轮船: blue hull, white cabin, red funnel.
add("ship", "轮船", "交通", [
  reg("hull", [p("I22", BL, 0, 0, 0, "-x"), p("B24", BL, 2, 0, 0, "x"), p("I22", BL, 6, 0, 0, "+x")]),
  reg("deck", [p("P28", W, 0, 0, 3, "x")]),
  reg("cabin", [p("B24", W, 2, 0, 4, "x"), p("T22", W, 2, 0, 7)]),
  reg("window", [p("R11", AZ, 1, 0, 4), p("R11", AZ, 1, 1, 4)]),
  reg("funnel", [p("RB2", R, 4, 0, 7), p("R22", K, 4, 0, 10)]),
]);

// ───────────────────────── 机器人 ─────────────────────────

add("robot-small", "小机器人", "机器人", [
  reg("leg", [p("B12", DG, 0, 0, 0, "z"), p("B12", DG, 3, 0, 0, "z")]),
  reg("body", [p("B24", LG, 0, 0, 3, "x"), p("B24", LG, 0, 0, 6, "x"), p("P26", DG, -1, 0, 9, "x"),
    p("B12", LG, -1, 0, 10, "z"), p("B12", LG, 4, 0, 10, "z")]),
  reg("head", [p("B12", LG, 1, 1, 10, "x"), p("P22", LG, 1, 0, 13)]),
  reg("eye", [p("B11", AZ, 1, 0, 10), p("B11", AZ, 2, 0, 10)]),
  reg("antenna", [p("RB1", DG, 1, 1, 14), p("R11", R, 1, 1, 17)]),
]);

add("robot-big", "大机器人", "机器人", [
  reg("foot", [p("P23", DG, 0, -1, 0, "z"), p("P23", DG, 4, -1, 0, "z")]),
  reg("leg", [p("B22", LG, 0, 0, 1), p("B22", LG, 4, 0, 1), p("B22", LG, 0, 0, 4), p("B22", LG, 4, 0, 4)]),
  reg("frame", [p("P24", DG, -1, 0, 7, "x"), p("P24", DG, 3, 0, 7, "x"), p("P24", DG, -1, 0, 14, "x"), p("P24", DG, 3, 0, 14, "x")]),
  reg("body", [p("B24", BL, 0, 0, 8, "x"), p("B22", BL, 4, 0, 8), p("B22", BL, 0, 0, 11), p("B24", BL, 2, 0, 11, "x")]),
  reg("arm", [p("B12", LG, -1, 0, 8, "z"), p("B12", LG, 6, 0, 8, "z"), p("B12", LG, -1, 0, 11, "z"), p("B12", LG, 6, 0, 11, "z")]),
  reg("head", [p("B11", LG, 1, 0, 15), p("B11", LG, 4, 0, 15), p("B14", LG, 1, 1, 15, "x"), p("P24", LG, 1, 0, 18, "x")]),
  reg("eye", [p("B11", Y, 2, 0, 15), p("B11", Y, 3, 0, 15)]),
  reg("antenna", [p("RB1", R, 1, 1, 19), p("RB1", R, 4, 1, 19)]),
]);

// ───────────────────────── 食物 ─────────────────────────

// 生日蛋糕: two tiers, cream layers, strawberries, candles.
add("cake", "生日蛋糕", "食物", [
  reg("sponge", [p("B24", TN, 0, 0, 0, "x"), p("B24", TN, 0, 2, 0, "x")]),
  reg("cream", [p("P24", W, 0, 0, 3, "z"), p("P24", W, 2, 0, 3, "z"), p("P24", W, 0, 0, 7, "z"), p("P24", W, 2, 0, 7, "z"), p("P22", W, 1, 1, 11)]),
  reg("sponge2", [p("B24", PK, 0, 0, 4, "x"), p("B24", PK, 0, 2, 4, "x"), p("B22", PK, 1, 1, 8)]),
  reg("candle", [p("RB1", R, 1, 1, 12), p("RB1", BL, 2, 2, 12)]),
  reg("flame", [p("R11", Y, 1, 1, 15), p("R11", Y, 2, 2, 15)]),
  reg("berry", [p("R11", R, 0, 0, 8), p("R11", R, 3, 0, 8), p("R11", R, 0, 3, 8), p("R11", R, 3, 3, 8),
    p("R11", R, 1, 0, 8), p("R11", R, 3, 1, 8), p("R11", R, 2, 3, 8), p("R11", R, 0, 2, 8)]),
]);

add("ice-cream", "冰淇淋", "食物", [
  reg("cone", [p("B22", TN, 1, 1, 0), p("I22", TN, 1, 0, 3, "-z"), p("I22", TN, 1, 2, 3, "+z"),
    p("I22", TN, 0, 0, 6, "-x"), p("I22", TN, 0, 2, 6, "-x"), p("I22", TN, 2, 0, 6, "+x"), p("I22", TN, 2, 2, 6, "+x")]),
  reg("scoop", [p("B24", PK, 0, 0, 9, "x"), p("B24", PK, 0, 2, 9, "x"),
    p("CU2", PK, 0, 0, 12, "-z"), p("CU2", PK, 2, 0, 12, "-z"), p("CU2", PK, 0, 2, 12, "+z"), p("CU2", PK, 2, 2, 12, "+z")]),
]);

// 汉堡: double burger: buns, two patties, cheese, lettuce, tomato.
add("burger", "汉堡", "食物", [
  reg("bun", [p("B24", TN, 0, 0, 0, "x"), p("B24", TN, 0, 2, 0, "x"), p("B24", TN, 0, 0, 10, "z"), p("B24", TN, 2, 0, 10, "z"),
    p("CU2", TN, 0, 0, 13, "-z"), p("CU2", TN, 2, 0, 13, "-z"), p("CU2", TN, 0, 2, 13, "+z"), p("CU2", TN, 2, 2, 13, "+z")]),
  reg("patty", [p("P24", BR, 0, 0, 3, "z"), p("P24", BR, 2, 0, 3, "z"), p("P24", BR, 0, 0, 4, "x"), p("P24", BR, 0, 2, 4, "x"),
    p("P24", BR, 0, 0, 7, "z"), p("P24", BR, 2, 0, 7, "z"), p("P24", BR, 0, 0, 8, "x"), p("P24", BR, 0, 2, 8, "x")]),
  reg("cheese", [p("P24", Y, 0, 0, 5, "z"), p("P24", Y, 2, 0, 5, "z")]),
  reg("lettuce", [p("P24", LI, 0, 0, 6, "x"), p("P24", LI, 0, 2, 6, "x")]),
  reg("tomato", [p("P24", R, 0, 0, 9, "z"), p("P24", R, 2, 0, 9, "z")]),
]);

// 西瓜片: half-moon slice standing up: green rind along the round edge, red flesh, black seeds.
add("watermelon", "西瓜片", "食物", [
  reg("rind", [p("I22", G, 2, 0, 0, "-x"), p("I22", G, 4, 0, 0, "+x"), p("I22", G, 1, 0, 3, "-x"), p("I22", G, 5, 0, 3, "+x"),
    p("I22", G, 0, 0, 6, "-x"), p("I22", G, 6, 0, 6, "+x")]),
  reg("flesh", [p("B22", R, 3, 0, 3), p("B11", R, 2, 0, 6), p("B12", R, 4, 0, 6, "x"), p("B14", R, 2, 1, 6, "x"),
    p("B12", R, 0, 0, 9, "x"), p("B12", R, 3, 0, 9, "x"), p("B12", R, 6, 0, 9, "x"), p("B14", R, 0, 1, 9, "x"), p("B14", R, 4, 1, 9, "x"),
    p("T24", R, 0, 0, 12, "x"), p("T24", R, 4, 0, 12, "x")]),
  reg("seed", [p("B11", K, 3, 0, 6), p("B11", K, 2, 0, 9), p("B11", K, 5, 0, 9)]),
]);

add("donut", "甜甜圈", "食物", [
  reg("dough", [p("BC", TN, 0, 0, 0, "+x+z"), p("BC", TN, 2, 0, 0, "-x+z"), p("BC", TN, 0, 2, 0, "+x-z"), p("BC", TN, 2, 2, 0, "-x-z")]),
  reg("icing", [p("P14", PK, 0, 0, 3, "x"), p("P14", PK, 0, 3, 3, "x"), p("P12", PK, 0, 1, 3, "z"), p("P12", PK, 3, 1, 3, "z")]),
  reg("sprinkle", [p("R11", Y, 1, 0, 4), p("R11", BL, 3, 1, 4), p("R11", W, 0, 2, 4), p("R11", G, 2, 3, 4), p("R11", Y, 3, 3, 4)]),
]);

// ───────────────────────── 植物 ─────────────────────────

add("tree", "小树", "植物", [
  reg("trunk", [p("B22", BR, 1, 1, 0), p("B22", BR, 1, 1, 3)]),
  reg("leaf", [p("P24", G, 1, 0, 6, "z"), p("B24", G, 0, 0, 7, "x"), p("B24", G, 0, 2, 7, "x"), p("B24", G, 0, 0, 10, "z"), p("B24", G, 2, 0, 10, "z"),
    p("CU2", G, 0, 0, 13, "-z"), p("CU2", G, 2, 0, 13, "-z"), p("CU2", G, 0, 2, 13, "+z"), p("CU2", G, 2, 2, 13, "+z")]),
]);

add("flower", "花朵", "植物", [
  reg("pot", [p("B24", O, 0, 0, 0, "x"), p("B24", O, 0, 2, 0, "x")]),
  reg("soil", [p("T14", BR, 0, 0, 3, "z"), p("T14", BR, 3, 0, 3, "z"), p("T12", BR, 1, 0, 3, "x"), p("T12", BR, 1, 3, 3, "x")]),
  reg("stem", [p("B22", G, 1, 1, 3), p("B22", G, 1, 1, 7)]),
  reg("leaf", [p("P26", G, -1, 1, 6, "x")]),
  reg("petal", [p("P24", PK, 0, 1, 10, "x"), p("P24", PK, 1, 0, 11, "z")]),
  reg("centre", [p("R22", Y, 1, 1, 12)]),
]);

add("cactus", "仙人掌", "植物", [
  reg("pot", [p("B24", O, 0, 0, 0, "x")]),
  reg("cactus", [p("B22", G, 1, 0, 3), p("P26", G, -1, 0, 6, "x"), p("B22", G, 1, 0, 7), p("B12", G, -1, 0, 7, "z"),
    p("B12", G, 4, 0, 7, "z"), p("B12", G, -1, 0, 10, "z"), p("B22", G, 1, 0, 10), p("R22", G, 1, 0, 13),
    p("T12", G, -1, 0, 13, "z"), p("T12", G, 4, 0, 10, "z")]),
  reg("flower", [p("R11", PK, 1, 0, 14)]),
]);

add("mushroom", "蘑菇", "植物", [
  reg("stem", [p("RB2", W, 1, 1, 0)]),
  reg("cap", [p("I22", R, 1, 0, 3, "-z"), p("I22", R, 1, 2, 3, "+z"), p("B24", R, 0, 0, 6, "z"), p("B24", R, 2, 0, 6, "z")]),
  reg("dot", [p("R11", W, 0, 0, 9), p("R11", W, 3, 1, 9), p("R11", W, 1, 2, 9), p("R11", W, 2, 0, 9), p("R11", W, 0, 3, 9), p("R11", W, 3, 3, 9)]),
]);

// ───────────────────────── 家具 ─────────────────────────

add("chair", "椅子", "家具", [
  reg("wood", [p("B11", BR, 0, 0, 0), p("B11", BR, 2, 0, 0), p("B11", BR, 0, 1, 0), p("B11", BR, 2, 1, 0),
    p("P23", BR, 0, 0, 3, "x"), p("B12", BR, 0, 1, 4, "x"), p("B11", BR, 2, 1, 4), p("B11", BR, 0, 1, 7), p("B12", BR, 1, 1, 7, "x"),
    p("T12", BR, 0, 1, 10, "x"), p("T11", BR, 2, 1, 10)]),
]);

add("table", "桌子", "家具", [
  reg("leg", [p("B11", BR, 0, 0, 0), p("B11", BR, 5, 0, 0), p("B11", BR, 0, 3, 0), p("B11", BR, 5, 3, 0),
    p("B11", BR, 0, 0, 3), p("B11", BR, 5, 0, 3), p("B11", BR, 0, 3, 3), p("B11", BR, 5, 3, 3)]),
  reg("top", [p("P26", BR, 0, 0, 6, "x"), p("P26", BR, 0, 2, 6, "x"), p("T24", BR, 0, 0, 7, "z"), p("T24", BR, 2, 0, 7, "z"), p("T24", BR, 4, 0, 7, "z")]),
]);

add("bed", "小床", "家具", [
  reg("frame", [p("P26", BR, 0, 0, 0, "x"), p("P26", BR, 0, 2, 0, "x"), p("B14", BR, 0, 0, 1, "z"), p("B14", BR, 0, 0, 4, "z"), p("B14", BR, 5, 0, 1, "z")]),
  reg("mattress", [p("B24", W, 1, 0, 1, "z"), p("B24", W, 3, 0, 1, "z"), p("P14", W, 1, 0, 4, "z")]),
  reg("blanket", [p("P24", BL, 2, 0, 4, "z"), p("P14", BL, 4, 0, 4, "z")]),
]);

add("sofa", "沙发", "家具", [
  reg("sofa", [p("P26", R, 0, 0, 0, "x"), p("P16", R, 0, 2, 0, "x"), p("B11", R, 0, 0, 1), p("B12", R, 0, 1, 1, "z"), p("B11", R, 5, 0, 1), p("B12", R, 5, 1, 1, "z"),
    p("B24", R, 1, 0, 1, "x"), p("B14", R, 1, 2, 1, "x"), p("B14", R, 0, 2, 4, "x"), p("B12", R, 4, 2, 4, "x"), p("T11", R, 0, 0, 4), p("T11", R, 0, 1, 4), p("T11", R, 5, 0, 4), p("T11", R, 5, 1, 4),
    p("T14", R, 0, 2, 7, "x"), p("T12", R, 4, 2, 7, "x")]),
  reg("cushion", [p("T22", Y, 1, 0, 4), p("T22", Y, 3, 0, 4)]),
]);

// ───────────────────────── 节日 ─────────────────────────

// 雪人: white body, stick arms, black buttons, red scarf, black top hat.
add("snowman", "雪人", "节日", [
  reg("snow", [p("B24", W, 0, 0, 0, "x"), p("B24", W, 0, 2, 0, "x"), p("B24", W, 0, 0, 3, "z"), p("B24", W, 2, 0, 3, "z"),
    p("B22", W, 1, 1, 6), p("P12", W, 1, 2, 9, "x"), p("B22", W, 1, 1, 10), p("B22", W, 1, 1, 14)]),
  reg("arm", [p("P16", BR, -1, 1, 9, "x")]),
  reg("button", [p("R11", K, 1, 0, 6), p("R11", K, 2, 0, 6)]),
  reg("scarf", [p("P24", R, 0, 1, 13, "x")]),
  reg("hat", [p("P24", K, 0, 1, 17, "x"), p("B22", K, 1, 1, 18)]),
]);

add("pumpkin", "南瓜灯", "节日", [
  reg("pumpkin", [p("P26", O, 0, 0, 0, "x"), p("P26", O, 0, 2, 0, "x"),
    p("B11", O, 0, 0, 1), p("B11", O, 5, 0, 1), p("B24", O, 0, 1, 1, "x"), p("B22", O, 4, 1, 1), p("B14", O, 0, 3, 1, "x"), p("B12", O, 4, 3, 1, "x"),
    p("B11", O, 0, 0, 4), p("B12", O, 2, 0, 4, "x"), p("B11", O, 5, 0, 4), p("B22", O, 0, 1, 4), p("B24", O, 2, 1, 4, "x"), p("B12", O, 0, 3, 4, "x"), p("B14", O, 2, 3, 4, "x"),
    p("P26", O, 0, 0, 7, "x"), p("P26", O, 0, 2, 7, "x"),
    p("C11", O, 0, 0, 8, "-x"), p("C11", O, 5, 0, 8, "+x"), p("C11", O, 0, 3, 8, "-x"), p("C11", O, 5, 3, 8, "+x")]),
  reg("face", [p("B14", K, 1, 0, 1, "x"), p("B11", K, 1, 0, 4), p("B11", K, 4, 0, 4)]),
  reg("stem", [p("B12", G, 2, 1, 8, "x")]),
]);

// 爱心: stands upright (faces -z): inverted slopes make the point, 2×2 curves the two round tops.
add("heart", "爱心", "节日", [
  reg("heart", [p("I22", R, 2, 0, 0, "-x"), p("I22", R, 4, 0, 0, "+x"),
    p("I22", R, 1, 0, 3, "-x"), p("B22", R, 3, 0, 3), p("I22", R, 5, 0, 3, "+x"),
    p("I22", R, 0, 0, 6, "-x"), p("B24", R, 2, 0, 6, "x"), p("I22", R, 6, 0, 6, "+x"),
    p("B24", R, 0, 0, 9, "x"), p("B24", R, 4, 0, 9, "x"),
    p("CU2", R, 0, 0, 12, "-x"), p("CU2", R, 2, 0, 12, "+x"), p("CU2", R, 4, 0, 12, "-x"), p("CU2", R, 6, 0, 12, "+x")]),
]);

add("gift", "礼物盒", "节日", [
  reg("box", [p("B24", R, 0, 0, 0, "x"), p("B24", R, 0, 2, 0, "x"), p("B24", R, 0, 0, 3, "z"), p("B24", R, 2, 0, 3, "z")]),
  reg("ribbon", [p("P24", Y, 0, 1, 6, "x"), p("P12", Y, 1, 0, 6, "x"), p("P12", Y, 1, 3, 6, "x"),
    p("C12", Y, 1, 1, 7, "-x"), p("C12", Y, 2, 1, 7, "+x")]),
]);

// 灯笼: red round-ish lantern with gold caps.
add("lantern", "灯笼", "节日", [
  reg("gold", [p("B22", Y, 1, 1, 0), p("B22", Y, 1, 1, 15), p("RB1", Y, 1, 1, 18)]),
  reg("lantern", [p("I22", R, 1, 0, 3, "-z"), p("I22", R, 1, 2, 3, "+z"), p("B24", R, 0, 0, 6, "z"), p("B24", R, 2, 0, 6, "z"),
    p("B24", R, 0, 0, 9, "x"), p("B24", R, 0, 2, 9, "x"),
    p("S22", R, 1, 0, 12, "-z"), p("S22", R, 1, 2, 12, "+z"),
    p("C12", R, 0, 0, 12, "-x"), p("C12", R, 0, 2, 12, "-x"), p("C12", R, 3, 0, 12, "+x"), p("C12", R, 3, 2, 12, "+x")]),
]);

// 圣诞树: tall cone: brown trunk, 6×6 tier, 4×4 tier, 2×2 top, round ornaments, yellow star.
add("christmas-tree", "圣诞树", "节日", [
  reg("trunk", [p("B22", BR, 2, 2, 0), p("B22", BR, 2, 2, 3)]),
  reg("tree", [p("P26", G, 2, 0, 6, "z"), p("P26", G, 0, 0, 7, "x"), p("P26", G, 0, 2, 7, "x"), p("P26", G, 0, 4, 7, "x"),
    p("S22", G, 0, 0, 8, "-x"), p("S22", G, 2, 0, 8, "-z"), p("S22", G, 4, 0, 8, "-z"), p("S22", G, 4, 2, 8, "+x"),
    p("S22", G, 4, 4, 8, "+x"), p("S22", G, 2, 4, 8, "+z"), p("S22", G, 0, 4, 8, "+z"), p("S22", G, 0, 2, 8, "-x"),
    p("B22", G, 2, 2, 8),
    p("S22", G, 1, 1, 11, "-x"), p("S22", G, 3, 1, 11, "-z"), p("S22", G, 3, 3, 11, "+x"), p("S22", G, 1, 3, 11, "+z"),
    p("B22", G, 2, 2, 14)]),
  reg("ball", [p("R11", R, 2, 1, 14), p("R11", Y, 4, 2, 14), p("R11", BL, 3, 4, 14), p("R11", W, 1, 3, 14)]),
  reg("star", [p("R22", Y, 2, 2, 17), p("C11", Y, 2, 2, 18, "-x"), p("C11", Y, 3, 2, 18, "-z"), p("C11", Y, 3, 3, 18, "+x"), p("C11", Y, 2, 3, 18, "+z")]),
]);

// 恐龙: green long-neck dinosaur, faces -x.
add("dinosaur", "恐龙", "动物", [
  reg("body", [p("B12", G, 1, 0, 0, "z"), p("B12", G, 4, 0, 0, "z"), p("B12", G, 1, 0, 3, "z"), p("B12", G, 4, 0, 3, "z"),
    p("P24", G, 0, 0, 6, "x"), p("P24", G, 4, 0, 6, "x"), p("B24", G, 1, 0, 7, "x"), p("CU2", G, 1, 0, 10, "-x"), p("CU2", G, 3, 0, 10, "+x"),
    p("B12", G, 0, 0, 7, "z"), p("B12", G, 0, 0, 10, "z"), p("B12", G, 0, 0, 13, "z"),
    p("P23", G, -2, 0, 16, "x"), p("B22", G, -1, 0, 17),
    p("B12", G, 5, 0, 7, "z"), p("S22", G, 6, 0, 7, "+x")]),
  reg("eye", [p("R11", K, -1, 0, 20), p("R11", K, -1, 1, 20)]),
]);

// 熊猫: sits facing -z; black legs, arms and ears, white belly and head, black eyes.
add("panda", "熊猫", "动物", [
  reg("black", [p("B24", K, 0, 0, 0, "x"), p("B11", K, 0, 0, 3), p("B11", K, 3, 0, 3), p("B14", K, 0, 1, 3, "x"),
    p("RB1", K, 0, 1, 9), p("RB1", K, 3, 1, 9)]),
  reg("white", [p("B12", W, 1, 0, 3, "x"), p("B24", W, 0, 0, 6, "x"), p("T12", W, 1, 1, 9, "x")]),
  reg("eye", [p("R11", K, 1, 0, 9), p("R11", K, 2, 0, 9)]),
  reg("cheek", [p("T11", W, 0, 0, 9), p("T11", W, 3, 0, 9)]),
]);

// 大房子: 6×4 house, door, two windows, red roof, chimney.
add("house-big", "大房子", "建筑", [
  reg("ground", [p("P26", G, 0, 0, 0, "x"), p("P26", G, 0, 2, 0, "x")]),
  reg("wall", [p("B12", W, 0, 0, 1, "x"), p("B12", W, 4, 0, 1, "x"), p("B14", W, 0, 3, 1, "x"), p("B12", W, 4, 3, 1, "x"), p("B12", W, 0, 1, 1, "z"), p("B12", W, 5, 1, 1, "z"),
    p("B11", W, 0, 0, 4), p("B11", W, 5, 0, 4), p("B12", W, 0, 1, 4, "z"), p("B11", W, 0, 3, 4), p("B12", W, 5, 1, 4, "z"), p("B11", W, 5, 3, 4), p("B14", W, 1, 3, 4, "x"),
    p("P26", W, 0, 0, 7, "x"), p("P26", W, 0, 2, 7, "x")]),
  reg("door", [p("B12", BR, 2, 0, 1, "x"), p("B12", BR, 2, 0, 4, "x")]),
  reg("window", [p("B11", AZ, 1, 0, 4), p("B11", AZ, 4, 0, 4)]),
  reg("roof", [p("S22", R, 0, 0, 8, "-z"), p("S22", R, 2, 0, 8, "-z"), p("S22", R, 4, 0, 8, "-z"),
    p("S22", R, 0, 2, 8, "+z"), p("S22", R, 2, 2, 8, "+z"), p("S22", R, 4, 2, 8, "+z"),
    p("T14", R, 0, 1, 11, "x"), p("T14", R, 0, 2, 11, "x"), p("T12", R, 5, 1, 11, "z")]),
  reg("chimney", [p("B12", DG, 4, 1, 11, "z"), p("B12", DG, 4, 1, 14, "z")]),
]);

// 城堡: two towers with pointed red roofs, wall with a gate and battlements.
add("castle", "城堡", "建筑", [
  reg("ground", [p("P24", G, 0, 0, 0, "x"), p("P24", G, 4, 0, 0, "x")]),
  reg("stone", [p("B22", LG, 0, 0, 1), p("B22", LG, 6, 0, 1), p("B22", LG, 0, 0, 4), p("B22", LG, 6, 0, 4),
    p("B11", LG, 1, 0, 7), p("B12", LG, 0, 1, 7, "x"), p("B11", LG, 6, 0, 7), p("B12", LG, 6, 1, 7, "x"),
    p("B22", LG, 0, 0, 10), p("B22", LG, 6, 0, 10),
    p("B12", LG, 2, 0, 1, "z"), p("B12", LG, 5, 0, 1, "z"), p("B12", LG, 2, 0, 4, "z"), p("B12", LG, 5, 0, 4, "z"),
    p("B14", LG, 2, 0, 7, "x"), p("B14", LG, 2, 1, 7, "x")]),
  reg("window", [p("B11", K, 0, 0, 7), p("B11", K, 7, 0, 7)]),
  reg("battlement", [p("B11", DG, 2, 0, 10), p("B11", DG, 4, 0, 10), p("B11", DG, 3, 1, 10), p("B11", DG, 5, 1, 10)]),
  reg("roof", [p("C11", R, 0, 0, 13, "-x"), p("C11", R, 1, 0, 13, "-z"), p("C11", R, 1, 1, 13, "+x"), p("C11", R, 0, 1, 13, "+z"),
    p("C11", R, 6, 0, 13, "-x"), p("C11", R, 7, 0, 13, "-z"), p("C11", R, 7, 1, 13, "+x"), p("C11", R, 6, 1, 13, "+z")]),
]);

// 高楼: white tower with azure windows on front and back, grey roof and antenna.
add("skyscraper", "高楼", "建筑", [
  reg("base", [p("P24", DG, 0, 0, 0, "x")]),
  reg("wall", [p("B11", W, 0, 0, 1), p("B11", W, 3, 0, 1), p("B11", W, 0, 1, 1), p("B11", W, 3, 1, 1), p("B24", W, 0, 0, 4, "x"),
    p("B11", W, 0, 0, 7), p("B11", W, 3, 0, 7), p("B11", W, 0, 1, 7), p("B11", W, 3, 1, 7), p("B24", W, 0, 0, 10, "x"),
    p("B11", W, 0, 0, 13), p("B11", W, 3, 0, 13), p("B11", W, 0, 1, 13), p("B11", W, 3, 1, 13), p("B24", W, 0, 0, 16, "x")]),
  reg("window", [p("B12", AZ, 1, 0, 1, "x"), p("B12", AZ, 1, 1, 1, "x"), p("B12", AZ, 1, 0, 7, "x"), p("B12", AZ, 1, 1, 7, "x"),
    p("B12", AZ, 1, 0, 13, "x"), p("B12", AZ, 1, 1, 13, "x")]),
  reg("roof", [p("P24", DG, 0, 0, 19, "x"), p("RB1", DG, 2, 0, 20), p("R11", R, 2, 0, 23)]),
]);

// 机器狗: grey robot dog, azure eyes, antenna ears, red lights.
add("robot-dog", "机器狗", "机器人", [
  reg("leg", [p("B12", DG, 0, 0, 0, "z"), p("B12", DG, 4, 0, 0, "z"), p("B12", DG, 0, 0, 3, "z"), p("B12", DG, 4, 0, 3, "z")]),
  reg("body", [p("P26", LG, 0, 0, 6, "x"), p("B24", LG, 1, 0, 7, "x"), p("B12", LG, 0, 0, 7, "z"), p("B12", LG, 5, 0, 7, "z"),
    p("P23", LG, -2, 0, 10, "x"), p("B22", LG, -1, 0, 11), p("P12", LG, -2, 0, 11, "z"), p("T24", LG, 1, 0, 10, "x")]),
  reg("eye", [p("R11", AZ, -1, 0, 14), p("R11", AZ, -1, 1, 14)]),
  reg("antenna", [p("RB1", DG, 0, 0, 14), p("RB1", DG, 0, 1, 14), p("RB1", DG, 5, 0, 10)]),
  reg("light", [p("R11", R, 0, 0, 17), p("R11", R, 0, 1, 17), p("R11", R, 5, 0, 13)]),
]);

// 餐桌椅: brown table with a plate, two red chairs with legs, seat and backrest, on a wooden floor.
add("dining-set", "餐桌椅", "家具", [
  reg("floor", [p("P28", TN, 1, -1, 0, "x"), p("P28", TN, 1, 1, 0, "x")]),
  reg("chair", [p("B11", R, 1, 0, 1), p("B11", R, 1, 1, 1), p("B11", R, 3, 0, 1), p("B11", R, 3, 1, 1), p("P23", R, 1, 0, 4, "x"),
    p("B12", R, 1, 0, 5, "z"), p("B12", R, 1, 0, 8, "z"), p("T12", R, 1, 0, 11, "z"),
    p("B11", R, 6, 0, 1), p("B11", R, 6, 1, 1), p("B11", R, 8, 0, 1), p("B11", R, 8, 1, 1), p("P23", R, 6, 0, 4, "x"),
    p("B12", R, 8, 0, 5, "z"), p("B12", R, 8, 0, 8, "z"), p("T12", R, 8, 0, 11, "z")]),
  reg("table", [p("B11", BR, 4, -1, 1), p("B11", BR, 5, -1, 1), p("B11", BR, 4, 2, 1), p("B11", BR, 5, 2, 1),
    p("B11", BR, 4, -1, 4), p("B11", BR, 5, -1, 4), p("B11", BR, 4, 2, 4), p("B11", BR, 5, 2, 4), p("P24", BR, 4, -1, 7, "z")]),
  reg("dish", [p("R22", W, 4, 0, 8)]),
  reg("fruit", [p("R11", R, 4, -1, 8), p("R11", O, 5, 2, 8)]),
]);

// 苹果树: round green crown with red apples on grass.
add("apple-tree", "苹果树", "植物", [
  reg("grass", [p("P24", G, 0, 0, 0, "z"), p("P24", G, 2, 0, 0, "z")]),
  reg("trunk", [p("B22", BR, 1, 1, 1), p("B22", BR, 1, 1, 4)]),
  reg("leaf", [p("P24", G, 1, 0, 7, "z"), p("B24", G, 0, 0, 8, "x"), p("B24", G, 0, 2, 8, "x"), p("B24", G, 0, 0, 11, "z"), p("B24", G, 2, 0, 11, "z"),
    p("S22", G, 0, 0, 14, "-x"), p("S22", G, 2, 0, 14, "-z"), p("S22", G, 2, 2, 14, "+x"), p("S22", G, 0, 2, 14, "+z"), p("B22", G, 1, 1, 17)]),
  reg("apple", [p("R11", R, 1, 0, 17), p("R11", R, 3, 1, 17), p("R11", R, 2, 3, 17), p("R11", R, 0, 2, 17), p("R11", R, 1, 1, 20), p("R11", R, 2, 2, 20)]),
  reg("leaf-top", [p("R11", G, 2, 1, 20), p("R11", G, 1, 2, 20)]),
]);

// 城堡大门: wall with an arched gate and a brown door, two towers with arrow slits and pointed roofs, battlements.
add("castle-gate", "城堡大门", "建筑", [
  reg("ground", [p("P26", G, 0, 0, 0, "x"), p("P24", G, 6, 0, 0, "x")]),
  reg("stone", [p("B22", LG, 0, 0, 1), p("B22", LG, 8, 0, 1), p("B12", LG, 2, 0, 1, "z"), p("B12", LG, 7, 0, 1, "z"),
    p("B22", LG, 0, 0, 4), p("B22", LG, 8, 0, 4), p("B12", LG, 2, 0, 4, "z"), p("B12", LG, 7, 0, 4, "z"),
    p("B12", LG, 1, 0, 7, "z"), p("B11", LG, 0, 1, 7), p("B12", LG, 8, 0, 7, "z"), p("B11", LG, 9, 1, 7),
    p("I22", LG, 2, 0, 7, "+x"), p("I22", LG, 6, 0, 7, "-x"),
    p("B14", LG, 2, 0, 10, "x"), p("B12", LG, 6, 0, 10, "x"), p("B12", LG, 2, 1, 10, "x"), p("B14", LG, 4, 1, 10, "x"),
    p("B22", LG, 0, 0, 10), p("B22", LG, 8, 0, 10), p("B22", LG, 0, 0, 13), p("B22", LG, 8, 0, 13)]),
  reg("door", [p("B14", BR, 3, 1, 1, "x"), p("B14", BR, 3, 1, 4, "x")]),
  reg("slit", [p("B11", K, 0, 0, 7), p("B11", K, 9, 0, 7)]),
  reg("battlement", [p("B11", DG, 2, 0, 13), p("B11", DG, 4, 0, 13), p("B11", DG, 5, 0, 13), p("B11", DG, 7, 0, 13)]),
  reg("roof", [p("C11", R, 0, 0, 16, "-x"), p("C11", R, 1, 0, 16, "-z"), p("C11", R, 1, 1, 16, "+x"), p("C11", R, 0, 1, 16, "+z"),
    p("C11", R, 8, 0, 16, "-x"), p("C11", R, 9, 0, 16, "-z"), p("C11", R, 9, 1, 16, "+x"), p("C11", R, 8, 1, 16, "+z")]),
]);

// 大帆船: long red hull, tan deck, two white sails with brown mast tops and red flags, cabin, lifebuoys.
add("sailboat-big", "大帆船", "交通", [
  reg("hull", [p("I22", R, 0, 0, 0, "-x"), p("B24", R, 2, 0, 0, "x"), p("B24", R, 6, 0, 0, "x"), p("I22", R, 10, 0, 0, "+x")]),
  reg("deck", [p("P28", TN, 0, 0, 3, "x"), p("P24", TN, 8, 0, 3, "x")]),
  reg("sail", [p("B24", W, 4, 0, 4, "x"), p("S22", W, 4, 0, 7, "-x"), p("B12", W, 6, 0, 7, "z"), p("B12", W, 7, 0, 7, "z"),
    p("S22", W, 5, 0, 10, "-x"), p("B12", W, 7, 0, 10, "z"), p("S22", W, 6, 0, 13, "-x"),
    p("S22", W, 1, 0, 4, "-x"), p("B12", W, 3, 0, 4, "z"), p("S22", W, 2, 0, 7, "-x")]),
  reg("mast", [p("RB1", BR, 7, 0, 16), p("RB1", BR, 3, 0, 10)]),
  reg("flag", [p("C11", R, 7, 1, 16, "+x"), p("C11", R, 3, 1, 10, "+x")]),
  reg("cabin", [p("B22", BR, 9, 0, 4), p("T22", BR, 9, 0, 7)]),
  reg("buoy", [p("R11", W, 8, 0, 4), p("R11", W, 8, 1, 4)]),
]);

// 树屋: brown trunk with a ladder, platform, little tan house with a door, windows and a green leafy roof.
add("tree-house", "树屋", "建筑", [
  reg("grass", [p("P24", G, 0, 0, 0, "z"), p("P24", G, 2, 0, 0, "z")]),
  reg("trunk", [p("B22", BR, 1, 1, 1), p("B22", BR, 1, 1, 4), p("B22", BR, 1, 1, 7), p("P24", BR, 0, 0, 10, "z"), p("P24", BR, 2, 0, 10, "z")]),
  reg("ladder", [p("B12", BR, 1, 0, 1, "x"), p("P12", TN, 1, 0, 4, "x"), p("B12", BR, 1, 0, 5, "x"), p("P12", TN, 1, 0, 8, "x"), p("P12", BR, 1, 0, 9, "x")]),
  reg("wall", [p("B11", TN, 0, 0, 11), p("B11", TN, 3, 0, 11), p("B14", TN, 0, 3, 11, "x"), p("B11", TN, 0, 2, 11), p("B11", TN, 3, 2, 11),
    p("B14", TN, 0, 0, 14, "x"), p("B14", TN, 0, 3, 14, "x"), p("B12", TN, 0, 1, 14, "z"), p("B12", TN, 3, 1, 14, "z")]),
  reg("window", [p("B11", AZ, 0, 1, 11), p("B11", AZ, 3, 1, 11)]),
  reg("leaf", [p("P26", G, -1, -1, 17, "z"), p("P26", G, 1, -1, 17, "z"), p("P26", G, 3, -1, 17, "z"),
    p("S22", G, -1, -1, 18, "-x"), p("S22", G, 1, -1, 18, "-z"), p("S22", G, 3, -1, 18, "-z"), p("S22", G, 3, 1, 18, "+x"),
    p("S22", G, 3, 3, 18, "+x"), p("S22", G, 1, 3, 18, "+z"), p("S22", G, -1, 3, 18, "+z"), p("S22", G, -1, 1, 18, "-x"),
    p("B22", G, 1, 1, 18),
    p("CU2", G, 0, 0, 21, "-z"), p("CU2", G, 2, 0, 21, "-z"), p("CU2", G, 0, 2, 21, "+z"), p("CU2", G, 2, 2, 21, "+z")]),
]);

// 霸王龙: green T-rex on two legs with feet, tail on the ground, tiny arms, big head with white teeth.
add("t-rex", "霸王龙", "动物", [
  reg("body", [p("P13", G, 1, 0, 0, "x"), p("P13", G, 1, 3, 0, "x"), p("P24", G, 5, 1, 0, "x"),
    p("B12", G, 2, 0, 1, "x"), p("B12", G, 2, 3, 1, "x"), p("B12", G, 2, 0, 4, "x"), p("B12", G, 2, 3, 4, "x"),
    p("B22", G, 4, 1, 1), p("S22", G, 6, 1, 1, "+x"), p("C12", G, 8, 1, 1, "+x"), p("B22", G, 3, 1, 4), p("S22", G, 5, 1, 4, "+x"),
    p("B24", G, 2, 0, 7, "z"), p("P24", G, 1, 0, 10, "x"), p("P24", G, 1, 2, 10, "x"), p("B24", G, 2, 0, 11, "z"),
    p("C11", G, 1, 0, 11, "-x"), p("C11", G, 1, 3, 11, "-x"),
    p("P24", G, 0, 1, 14, "x"), p("B12", G, 1, 1, 15, "z"), p("B22", G, 2, 1, 15), p("P12", G, 0, 1, 16, "z"), p("P12", G, 0, 1, 17, "z"),
    p("P24", G, 0, 1, 18, "x")]),
  reg("teeth", [p("P12", W, 0, 1, 15, "z")]),
  reg("eye", [p("R11", K, 1, 1, 19), p("R11", K, 1, 2, 19)]),
]);

// The prototype builder retains its 8–40-piece policy. The expansion publisher includes
// its own 4–8-piece pocket range while using the same placement helpers and auto-stepper.
export const expansionDesigns: Design[] = [];
const addExpansion = (id: string, name: string, theme: string, pieces: ReturnType<typeof p>[]) =>
  expansionDesigns.push({ id, name, theme, pieces });

// Pocket-sized originals. Each sculpture has an identifiable silhouette in 4–8 rectangular pieces.
addExpansion("mini-duckling-seven", "池塘小鸭", "动物", [
  p("B23", Y, 0, 0, 0), p("P22", O, -1, 0, 3), p("P12", Y, 1, 0, 3, "z"), p("P12", Y, 2, 0, 3, "z"),
  p("B22", Y, 0, 0, 4), p("P11", K, 0, 0, 7), p("P11", K, 0, 1, 7),
]);
addExpansion("mini-tortoise-eight", "草地龟宝宝", "动物", [
  p("P14", LI, 0, 0, 0, "z"), p("P14", LI, 3, 0, 0, "z"), p("P24", LI, 0, 1, 1),
  p("P22", LI, -1, 1, 2), p("B12", LI, -1, 1, 3, "z"), p("P11", K, -1, 1, 6),
  p("B22", G, 1, 1, 2), p("P12", G, 2, 1, 5, "z"),
]);
addExpansion("mini-toadstool-five", "红伞小蘑菇", "植物", [
  p("P22", G, 0, 0, 0), p("B12", TN, 0, 0, 1, "z"), p("P23", R, -1, 0, 4),
  p("P22", R, 0, 0, 5), p("P11", W, 0, 0, 6),
]);
addExpansion("mini-car-six", "口袋小汽车", "交通", [
  p("B12", K, 0, 0, 0, "z"), p("B12", K, 3, 0, 0, "z"), p("P24", R, 0, 0, 3),
  p("B12", AZ, 1, 0, 4, "z"), p("B12", R, 2, 0, 4, "z"), p("P22", R, 1, 0, 7),
]);
addExpansion("mini-rocket-eight", "口袋小火箭", "交通", [
  p("P24", R, 0, 0, 0), p("B22", W, 1, 0, 1), p("B12", R, 0, 0, 1, "z"), p("B12", R, 3, 0, 1, "z"),
  p("P22", AZ, 1, 0, 4), p("B22", W, 1, 0, 5), p("P12", R, 1, 0, 8, "z"), p("B11", R, 1, 0, 9),
]);
addExpansion("mini-fir-six", "小小松树", "植物", [
  p("P22", TN, 0, 0, 0), p("B12", BR, 0, 0, 1, "z"), p("P24", G, -1, 0, 4),
  p("P22", LI, 0, 0, 5), p("B12", G, 0, 0, 6, "z"), p("P11", LI, 0, 0, 9),
]);
addExpansion("mini-dinghy-five", "小红帆", "交通", [
  p("P26", BL, 0, 0, 0), p("P24", W, 1, 0, 1), p("B13", R, 1, 1, 2),
  p("B12", R, 2, 1, 5), p("B11", Y, 3, 1, 8),
]);
addExpansion("mini-bench-four", "公园长椅", "家具", [
  p("B12", DG, 0, 0, 0, "z"), p("B12", DG, 3, 0, 0, "z"), p("P24", TN, 0, 0, 3), p("B14", BR, 0, 1, 4),
]);

// Rectangular reconstructions of silhouettes in the original review sheets. The muzzle,
// ears, feet, windows, fins or sail are built into the geometry from bottom to top.
addExpansion("giraffe-mvp", "花斑长颈鹿", "动物", [
  p("P12", BR, 0, 0, 0, "z"), p("P12", BR, 3, 0, 0, "z"),
  p("B12", Y, 0, 0, 1, "z"), p("B12", Y, 3, 0, 1, "z"),
  p("B12", Y, 0, 0, 4, "z"), p("B12", Y, 3, 0, 4, "z"), p("B24", Y, 0, 0, 7),
  p("B12", Y, 0, 0, 10, "z"), p("P12", BR, 0, 0, 13, "z"), p("B12", Y, 0, 0, 14, "z"),
  p("B12", Y, 0, 0, 17, "z"), p("P22", TN, -1, 0, 20), p("B12", Y, 0, 0, 21, "z"),
  p("P11", K, -1, 0, 21), p("P11", K, -1, 1, 21), p("P11", BR, 0, 0, 24), p("P11", BR, 0, 1, 24),
  p("P11", BR, 2, 0, 10), p("P11", BR, 3, 1, 10),
]);
addExpansion("rabbit-mvp", "长耳白兔", "动物", [
  p("P24", W, 0, 0, 0, "z"), p("P24", W, 2, 0, 0, "z"), p("B24", W, 0, 1, 1),
  p("P22", W, 1, 3, 1), p("B22", W, 1, 1, 4), p("B24", W, 0, 1, 7),
  p("B11", W, 0, 2, 10), p("B11", W, 3, 2, 10), p("B11", W, 0, 2, 13), p("B11", W, 3, 2, 13),
  p("P11", PK, 0, 2, 16), p("P11", PK, 3, 2, 16), p("P11", K, 0, 1, 10), p("P11", K, 3, 1, 10),
  p("P12", PK, 1, 1, 10),
]);
addExpansion("dog-mvp", "垂耳小狗", "动物", [
  p("B12", TN, 0, 0, 0, "z"), p("B12", TN, 4, 0, 0, "z"), p("B26", TN, 0, 0, 3),
  p("B12", BR, 5, 0, 6, "z"), p("P12", W, 5, 0, 9, "z"),
  p("P22", R, 0, 0, 6), p("P23", TN, -1, 0, 7), p("B22", TN, 0, 0, 8), p("P12", K, -1, 0, 8, "z"),
  p("P24", TN, 0, -1, 11, "z"), p("B22", TN, 0, 0, 12), p("P11", BR, 1, -1, 12),
  p("P11", BR, 1, 2, 12), p("P11", K, 0, -1, 12), p("P11", K, 0, 2, 12),
]);
addExpansion("snail-mvp", "背着花壳的蜗牛", "动物", [
  p("P28", LI, 0, 0, 0), p("P14", LI, 0, -1, 1, "z"), p("B11", LI, 0, -1, 2), p("B11", LI, 0, 2, 2),
  p("P11", K, 0, -1, 5), p("P11", K, 0, 2, 5),
  p("B26", O, 1, 0, 1), p("B22", O, 1, 0, 4), p("B23", Y, 3, 0, 4), p("B12", O, 6, 0, 4, "z"),
  p("P26", Y, 1, 0, 7), p("B12", O, 1, 0, 8, "z"), p("B12", Y, 2, 0, 8, "z"),
  p("B22", O, 3, 0, 8), p("B12", Y, 5, 0, 8, "z"), p("B12", O, 6, 0, 8, "z"),
  p("B24", O, 2, 0, 11), p("P22", O, 3, 0, 14),
]);
addExpansion("elephant-mvp", "长鼻大象", "动物", [
  p("B22", LG, 1, 0, 0), p("B22", LG, 5, 0, 0), p("B23", DG, -4, 0, 0), p("B12", LG, -3, 0, 3, "z"),
  p("B26", LG, 1, 0, 3), p("P26", LG, -3, 0, 6), p("B12", LG, -3, 0, 7, "z"),
  p("B24", LG, 3, 0, 6), p("B22", LG, 1, 0, 7), p("P24", LG, -1, -1, 7, "z"),
  p("B22", LG, -1, 0, 8), p("B12", DG, -1, -1, 8), p("B12", DG, -1, 2, 8),
  p("B12", LG, -2, 0, 7, "z"), p("P11", K, -2, 0, 10), p("P11", K, -2, 1, 10),
]);
addExpansion("turtle-mvp", "花纹龟壳", "动物", [
  p("B11", LI, 0, 0, 0), p("B11", LI, 3, 0, 0), p("B11", LI, 0, 3, 0), p("B11", LI, 3, 3, 0),
  p("P24", LI, 0, 0, 3, "z"), p("P24", LI, 2, 0, 3, "z"), p("P26", LI, 1, -2, 4, "z"),
  p("P14", G, 0, 0, 4, "z"), p("P14", G, 3, 0, 4, "z"), p("B24", G, 1, 0, 5, "z"),
  p("P22", LI, 1, 1, 8), p("B12", LI, 1, -2, 5), p("P11", K, 1, -2, 8), p("P11", K, 2, -2, 8),
]);
addExpansion("plane-mvp", "蓝翼小飞机", "交通", [
  p("P26", W, 0, 0, 0), p("P28", MB, 1, -3, 1, "z"), p("P12", AZ, 0, 0, 1, "z"), p("P14", MB, 5, -1, 1, "z"),
  p("B12", AZ, 0, 0, 2, "z"), p("B22", W, 1, 0, 2), p("P22", BL, 3, 0, 1), p("B12", R, 5, 0, 2, "z"),
  p("P12", AZ, 1, 0, 5, "z"), p("P12", BL, 1, -2, 2), p("P12", BL, 1, 3, 2),
]);
addExpansion("sailboat-mvp", "迎风大三角帆", "交通", [
  p("P28", BL, 0, 0, 0), p("B26", TN, 1, 0, 1), p("P12", BL, 0, 0, 1, "z"), p("P12", BL, 7, 0, 1, "z"),
  p("P18", W, 0, 0, 4), p("P18", W, 0, 1, 4),
  p("B11", BR, 2, 1, 5), p("B14", W, 3, 1, 5), p("B11", BR, 2, 1, 8), p("B13", W, 3, 1, 8),
  p("B11", BR, 2, 1, 11), p("B12", W, 3, 1, 11), p("B11", BR, 2, 1, 14), p("B11", W, 3, 1, 14),
  p("P13", R, 2, 1, 17),
]);
addExpansion("submarine-mvp", "黄潜水艇", "交通", [
  p("P28", DG, 0, 0, 0), p("B26", Y, 1, 0, 1), p("P12", Y, 0, 0, 1, "z"), p("P12", Y, 7, 0, 1, "z"),
  p("P26", Y, 1, 0, 4), p("B12", AZ, 2, 0, 5, "z"), p("B12", Y, 3, 0, 5, "z"), p("B12", AZ, 4, 0, 5, "z"),
  p("P26", Y, 1, 0, 8), p("B12", LG, 3, 0, 9), p("P13", DG, 3, 0, 12), p("B12", Y, 7, 0, 2, "z"),
]);
addExpansion("rocket-mvp", "红翼飞天火箭", "交通", [
  p("P24", DG, 0, 0, 0), p("P24", DG, 0, 2, 0), p("B24", W, 1, 0, 1, "z"),
  p("B12", R, 0, 1, 1, "z"), p("B12", R, 3, 1, 1, "z"),
  p("B22", W, 1, 1, 4), p("P22", BL, 1, 1, 7), p("B22", W, 1, 1, 8),
  p("P22", R, 1, 1, 11), p("B12", R, 1, 1, 12), p("P11", R, 1, 1, 15),
]);

// Miniatures for mixed bricks and plates, each built from 9–15 parts.
export const handfulDesigns: Design[] = [
  { id: "handful-armchair", name: "扶手软沙发", theme: "家具", pieces: [
    p("B12", BR, 0, 0, 0, "z"), p("B22", BR, 2, 0, 0),
    p("P24", LI, 0, 0, 3), p("P22", G, 1, 0, 4), p("P12", LI, 0, 0, 4, "z"),
    p("P12", LI, 3, 0, 4, "z"), p("B14", G, 0, 1, 5),
    p("P11", Y, 0, 0, 5), p("P11", Y, 3, 0, 5),
  ] },
  { id: "handful-goal", name: "草地小球门", theme: "玩具", pieces: [
    p("P23", LI, 0, 0, 0, "z"), p("P22", LI, 3, 0, 0),
    p("P14", G, 0, 1, 1), p("B11", W, 0, 1, 2), p("B11", W, 3, 1, 2),
    p("P14", W, 0, 1, 5), p("P12", R, 1, 1, 6), p("P11", Y, 1, 0, 1), p("P12", G, 3, 0, 1),
  ] },
  { id: "handful-canal-boat", name: "运河小轮船", theme: "交通", pieces: [
    p("P24", BL, 0, 0, 0), p("P22", BL, 4, 0, 0), p("P16", W, 0, 0, 1),
    p("P14", W, 1, 1, 1), p("B22", W, 2, 0, 2), p("P23", AZ, 2, 0, 5),
    p("B11", K, 0, 0, 2), p("P11", R, 0, 0, 5), p("P12", TN, 4, 0, 2),
  ] },
  { id: "handful-piano", name: "玩偶小钢琴", theme: "家具", pieces: [
    p("B12", BR, 0, 0, 0, "z"), p("B22", BR, 2, 0, 0),
    p("P24", K, 0, 0, 3), p("P14", W, 0, 0, 4), p("B14", K, 0, 1, 4),
    p("P12", TN, 1, 1, 7), p("P13", W, 0, 1, 8), p("P11", K, 1, 0, 5), p("P11", K, 3, 0, 5),
  ] },
  { id: "handful-desk-lamp", name: "弯脖小台灯", theme: "家具", pieces: [
    p("P23", MB, 0, 0, 0), p("P22", AZ, 0, 0, 1), p("B12", MB, 0, 0, 2, "z"),
    p("B12", AZ, 0, 0, 5, "z"), p("B12", MB, 0, 0, 8, "z"), p("P23", MB, 0, 0, 11),
    p("P12", Y, 1, 1, 12), p("P12", W, 1, 0, 12), p("P22", Y, 1, 0, 13), p("P11", O, 2, 0, 1),
  ] },
  { id: "handful-fruit-stall", name: "彩棚水果摊", theme: "建筑", pieces: [
    p("P24", TN, 0, 0, 0), p("B12", O, 0, 0, 1, "z"), p("B12", O, 3, 0, 1, "z"),
    p("B11", BR, 0, 1, 4), p("B11", BR, 3, 1, 4), p("P14", R, 0, 1, 7),
    p("P22", W, 0, 0, 8), p("P22", R, 2, 0, 8), p("P14", TN, 0, 0, 4),
    p("P12", Y, 1, 0, 5), p("P11", R, 3, 0, 5),
  ] },
  { id: "handful-castle-gate", name: "小城堡门楼", theme: "建筑", pieces: [
    p("P24", TN, 0, 0, 0), p("B12", LG, 0, 0, 1, "z"), p("B12", LG, 3, 0, 1, "z"),
    p("B12", LG, 0, 0, 4, "z"), p("B12", LG, 3, 0, 4, "z"), p("B24", LG, 0, 0, 7),
    p("P24", DG, 0, -1, 10), p("P24", DG, 0, 1, 10),
    p("B11", LG, 0, -1, 11), p("B11", LG, 3, -1, 11),
    p("B11", LG, 0, 2, 11), p("B11", LG, 3, 2, 11),
  ] },
];
