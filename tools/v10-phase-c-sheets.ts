// Generate Phase C visual review deliverables:
// 1. evidence/gen/v10/contact-sheet-c.png (numbered-only blind sheet containing ONLY the 23 reworked/minor-fix/de-branded/redesigned models — zero names)
// 2. evidence/gen/v10/phase-c-before-after-1.png & phase-c-before-after-2.png (side-by-side before/after comparisons for every changed design)
// 3. evidence/gen/v10/contact-sheet-c-key.md (strict answer key applying the new 2-distinguishing-visual-features rule, plus dropped 11 summary)
// 4. evidence/gen/v10/figure-stands-scale.png (updated true-scale side elevation for all 14 stands including the 3 redesigned fridge stands)
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";
import { catalogue, root } from "../models/src/lib";
import { selectDesigns } from "../models/gen/selection";
import { V10_NEW_MOULDS } from "../core/library-checks";

const outDir = path.join(root, "evidence/gen/v10");
const beforeDir = path.join(outDir, "phase-c-before");
fs.mkdirSync(outDir, { recursive: true });

interface StrictReview {
  group: "冰箱贴底座改形" | "去品牌改配色" | "小修项" | "重做保留";
  origNum: string;
  target: string;
  misread: string;
  distinctFeatures: string; // At least 2 visible geometric features on the render itself that `misread` lacks
}

// Ordered list of the 23 Phase C modified/reworked/de-branded retained models
const PHASE_C_ITEMS: { id: string; review: StrictReview }[] = [
  // ---- 3 redesigned fridge stands (012-014; 011 kept as baseline reference) ----
  {
    id: "figstand-fridge-arch-m",
    review: {
      group: "冰箱贴底座改形", origNum: "012",
      target: "带高耸白色拱门背墙与底部双斜撑的冰箱贴手办台（承重待实测）",
      misread: "普通矮墙桌面托盘或挂钩盒",
      distinctFeatures: "1) 后背墙正中升起带 3659 镂空圆拱窗洞的白色双柱牌门框，轮廓高出两侧围边；2) 底部背向斜撑与平整大光面台板呈典型悬挑托台结构",
    },
  },
  {
    id: "figstand-fridge-balcony-m",
    review: {
      group: "冰箱贴底座改形", origNum: "013",
      target: "前侧架高镂空阳台护栏与角落小花的深红木色冰箱贴手办台（承重待实测）",
      misread: "平边方框托盘或普通置物盒",
      distinctFeatures: "1) 前沿左右立柱托起高于台面的镂空横向扶手栏杆，栏杆下方留出通透横缝；2) 护栏左前角装有独立粉色五瓣小花，围栏形态显著区别于纯平边底座",
    },
  },
  {
    id: "figstand-fridge-wing-m",
    review: {
      group: "冰箱贴底座改形", origNum: "014",
      target: "左右高耸斜坡机甲护翼的黑黄警戒风冰箱贴手办台（承重待实测）",
      misread: "普通平底托架或黄黑收纳盒",
      distinctFeatures: "1) 台面左右两侧沿边缘竖起前倾斜坡双层机甲侧翼（后高前斜）；2) 平台内保留 8×6 完整大块浅灰光面且下方带斜撑悬臂结构",
    },
  },
  // ---- 2 de-brand-only items ----
  {
    id: "v10-fries",
    review: {
      group: "去品牌改配色", origNum: "049",
      target: "白底天蓝条纹小食纸盒与高低错落的金黄薯条",
      misread: "插着黄砖块的笔筒或彩色方块杯",
      distinctFeatures: "1) 顶部多根细长 1×1 金黄方柱呈高低阶梯状成簇斜排探出盒口（而非平口盖子）；2) 盒身前侧带中低位浅蓝横腰线、后壁略高于前壁呈典型外带小食纸盒切口",
    },
  },
  {
    id: "v10-alien-bot",
    review: {
      group: "去品牌改配色", origNum: "066",
      target: "橙白宇航服配天蓝独眼外星头与双黄尖锥天线的小外星人",
      misread: "彩色积木人偶或普通小机器人",
      distinctFeatures: "1) 头部正中仅有一枚大号居中印刷单眼砖（区别于常见双目人偶）；2) 头顶左右竖起两根尖锥形黄色外星触角天线",
    },
  },
  // ---- 10 minor-fix items ----
  {
    id: "v10-lantern",
    review: {
      group: "小修项", origNum: "030",
      target: "上下收腰鼓腹带金色腰带、底挂金流苏、顶架拱形黑提手的中秋红灯笼",
      misread: "红白花瓶或红色奖杯",
      distinctFeatures: "1) 顶部跨越双肩架起带镂空洞口的 3659 拱形提手（花瓶/奖杯无顶拱提梁）；2) 底部上下收口金环下垂细长圆流苏柱，中腰带一圈细金腰线",
    },
  },
  {
    id: "v10-retro-tv",
    review: {
      group: "小修项", origNum: "038",
      target: "深棕木箱、宽大青蓝显像管屏幕、右侧白红旋钮与顶部双锥兔耳天线的复古小电视",
      misread: "老式收音机或微波炉",
      distinctFeatures: "1) 机顶正中底座左右分叉立出两根细尖锥形兔耳天线（微波炉无双天线）；2) 正面左侧为占宽过半的整块明亮青蓝竖屏，右侧独立排布双层白红圆形旋钮与机顶散热格栅",
    },
  },
  {
    id: "v10-bday-crown",
    review: {
      group: "小修项", origNum: "040",
      target: "中空厚实金圈、正面镶红宝石、环周竖起 6 枚金尖顶与红蓝顶珠的生日小皇冠",
      misread: "方形金围栏或小型城堡塔顶",
      distinctFeatures: "1) 环周顶部立有 6 枚等距尖锥金顶，其中前排三枚顶尖镶嵌独立红、蓝圆珠；2) 整体为内部通透中空的闭合圆环头箍结构，正面金圈正中嵌有横向红宝石",
    },
  },
  {
    id: "v10-starfish",
    review: {
      group: "小修项", origNum: "058",
      target: "浅蓝海面底板上五条清晰分离、末端斜坡收尖的橘黄海滩大海星",
      misread: "橘色小花或十字齿轮",
      distinctFeatures: "1) 明确呈五腕放射状分布（上 1、左右各 1、下分 2 腿，腕间露大面积浅蓝底板间隙，区别于四瓣十字）；2) 每条腕端以斜坡尖角收窄且脊背点缀多颗黄色圆颗粒凸起",
    },
  },
  {
    id: "v10-lunar-rover",
    review: {
      group: "小修项", origNum: "063",
      target: "四组宽黑轮架、金黄仪器箱、前高双青眼摄像桅杆与后置白抛物面天线的月球探险车",
      misread: "普通四轮工程车或遥控小车",
      distinctFeatures: "1) 车头高耸独立立柱顶横架带双青蓝圆镜头的立体相机云台；2) 车尾另立高架白色 2×2 圆形抛物面雷达碟与黄色馈源尖锥，尾部铺深蓝太阳能电池板",
    },
  },
  {
    id: "v10-fire-truck",
    review: {
      group: "小修项", origNum: "067",
      target: "三轴黑轮、红身白腰线、蓝警灯驾驶室与车顶灰色格栅白色长云梯的消防云梯车",
      misread: "普通红色厢式货车或救护车",
      distinctFeatures: "1) 车顶自后部灰转台向前探出长条白色云梯架，梯面铺设三段 2412 银灰金属横档格栅；2) 驾驶室顶装双蓝圆警灯且车身贯穿醒目红白红三段色带",
    },
  },
  {
    id: "v10-biplane",
    review: {
      group: "小修项", origNum: "069",
      target: "上下双层宽红机翼、翼端双棕支柱、前黑桨叶黄鼻锥与后白尾翼的红色双翼机",
      misread: "红色单翼飞机或小红车",
      distinctFeatures: "1) 机身上下平行叠架两层等宽 8 凸点宽大红翼，翼端以双层棕木支柱撑出清晰可见的通透翼间空隙；2) 机头装横向黑色螺旋桨叶配黄圆整流罩，机尾竖立白色斜坡尾舵",
    },
  },
  {
    id: "v10-excavator",
    review: {
      group: "小修项", origNum: "072",
      target: "黑履带底盘、左置青窗黄驾驶室、高拱鹅颈黄色挖臂与前伸灰黑挖斗的黄色挖掘机",
      misread: "普通黄色卡车或推土机",
      distinctFeatures: "1) 机身右侧高耸出明显高于驾驶室顶部的折角鹅颈形黄色长臂与黑色液压关节；2) 长臂前端垂直下探连接独立离身前伸的灰黑斜坡挖斗，而非车头平贴推铲",
    },
  },
  {
    id: "v10-camera",
    review: {
      group: "小修项", origNum: "087",
      target: "黑革机身、银灰机顶盖、中央梯形取景器、红快门与前探青蓝玻璃镜头筒的复古相机",
      misread: "黑灰收音机或小音响",
      distinctFeatures: "1) 机身正面正中向前突出完整的黑灰圆方镜头筒，镜头端面镶嵌银环与青蓝玻璃镜片；2) 银色机顶正中凸起斜肩五棱镜取景器，右端配鲜红圆形快门键、左端配黄旋钮",
    },
  },
  {
    id: "v10-windmill",
    review: {
      group: "小修项", origNum: "098",
      target: "白石塔身、尖红锥顶与塔前正挂四叶等长十字棕米木帆叶的荷兰小风车",
      misread: "红顶白灯塔或路边小亭子",
      distinctFeatures: "1) 白色塔身正前方悬挂完整四叶对称十字形棕米木质风车帆叶（上下左右等长），中心装鲜红圆轴心；2) 塔顶为高耸尖锥形红色圆锥帽而非平顶灯室",
    },
  },
  // ---- 8 reworked & kept items (from the 19 redo list) ----
  {
    id: "v10-hotdog",
    review: {
      group: "重做保留", origNum: "047",
      target: "双侧圆弧米黄长面包夹着两端探出的暗红香肠与交错亮黄芥末条的芥末小热狗",
      misread: "三明治或黄色小船",
      distinctFeatures: "1) 暗红长条香肠两端均整格探出米黄面包体之外并做圆弧收头（区别于平齐三明治）；2) 面包左右对称呈外圆内夹槽形态，香肠顶脊铺有锯齿状错位亮黄芥末条",
    },
  },
  {
    id: "v10-ramen",
    review: {
      group: "重做保留", origNum: "048",
      target: "窄圈足外扩黑红敞口大碗、黄汤面配蛋黄鱼板葱花与横架双米色长筷的拉面小碗",
      misread: "黑红果盘或积木托盘",
      distinctFeatures: "1) 碗口一侧平行横架两根细长米色长筷并长幅探出碗沿之外；2) 底部为细窄 2×2 圈足经反斜坡大角度外扩成红边敞口深碗，碗心铺满黄汤、蛋白蛋黄、粉鱼板与绿葱花",
    },
  },
  {
    id: "v10-scooter",
    review: {
      group: "重做保留", origNum: "071",
      target: "前后黑轮、低跨步踏板空档、白前护板红泥瓦、黑鞍座与三凸点车把黄头灯的城市踏板车",
      misread: "迷你推车或小红卡车",
      distinctFeatures: "1) 前置竖直白护板与后置红车尾黑鞍座之间留出明显的低凹 U 形跨步脚踏空档；2) 车首顶部横向伸出 T 形三凸点宽车把，两端黑握把居中嵌黄色圆头灯，单列窄轮呈两轮车比例",
    },
  },
  {
    id: "v10-alarm-clock",
    review: {
      group: "重做保留", origNum: "089",
      target: "圆弧顶角红机身、白表盘居中黑指针、顶架双枚金色圆顶大铃铛与中央黑敲槌的双铃小闹钟",
      misread: "烤面包机或红色小音响",
      distinctFeatures: "1) 顶部两根银灰立柱高高撑起左右两枚 30367 金色半球大铃铛，两铃之间夹有独立黑色小敲槌（烤面包机无双半球顶铃与敲槌）；2) 机身顶角以斜坡收圆，白色表盘正中横置醒目黑色指针",
    },
  },
  {
    id: "v10-spinning-top",
    review: {
      group: "重做保留", origNum: "091",
      target: "窄尖底轴经黄反斜坡急扩至 4×4 红蓝飞轮、顶收四斜坡与纤细红白捻柄的彩虹小陀螺",
      misread: "彩色飞碟或矮花盆",
      distinctFeatures: "1) 底部为窄小 2×2 圆轴尖端经反斜坡急速外扩成宽大菱形飞轮体（花盆无上窄下更尖的对称双锥菱形）；2) 顶部四面斜坡向心收拢并居中竖起细长红尖白杆手指捻柄",
    },
  },
  {
    id: "v10-rocking-horse",
    review: {
      group: "重做保留", origNum: "092",
      target: "8 凸点长双端上翘棕木摇板、前后分立马腿、红马鞍、棕鬃毛前探马吻与后尾的摇摇小木马",
      misread: "普通玩具小狗或积木凳",
      distinctFeatures: "1) 四蹄共同立于前后大幅伸出马身且双端上翘的 8 凸点长弧形木质摇板上（普通动物无前后伸展摇板）；2) 马背配独立鲜红马鞍，高颈后沿带深棕鬃毛且双耳黑点与前探斜坡马吻构成马首轮廓",
    },
  },
  {
    id: "v10-teddy-bear",
    review: {
      group: "重做保留", origNum: "093",
      target: "宽体棕毛淡棕肚皮、红领结、双侧分开的正面印刷眼、前探黑鼻淡棕吻部与双圆耳的泰迪小熊",
      misread: "棕色小狗或方形小猴",
      distinctFeatures: "1) 坐姿前伸淡棕短圆脚掌配合双侧垂臂与圆润 4 凸点宽体淡棕肚皮（非四足趴卧犬形）；2) 头顶左右竖起两枚独立圆柱形小熊圆耳，宽脸两侧分置 `3005pe1` 正面印刷眼并配红领结",
    },
  },
  {
    id: "v10-treasure-chest",
    review: {
      group: "重做保留", origNum: "100",
      target: "6×4 深棕木箱体配黑铁箍与中央金色锁扣、后掀高拱弧形箱盖、内堆金币与红蓝宝石的海盗藏宝箱",
      misread: "棕色小沙发或敞口书桌",
      distinctFeatures: "1) 箱体正面两侧装黑色竖铁箍、正中镶嵌独立金黄色锁扣板（沙发/书桌无箱锁铁箍）；2) 后方掀起带黑铁带的拱顶弧形木箱盖，敞开箱膛内堆满黄圆金币与红、蓝宝石圆粒",
    },
  },
];

const DROPPED_11 = [
  { origNum: "034", id: "v10-jellyfish", name: "发光小水母", attempts: 3, reason: "四角柱版像粉色凉亭、中柱版像粉色蘑菇/遮阳伞，凸点朝上无透明件与细软悬丝，放弃" },
  { origNum: "046", id: "v10-onigiri", name: "海苔饭团", attempts: 2, reason: "正交白三角+底黑块在绿板/木板上仍像冰屋或雪顶小屋，缺 2 处区分特征，放弃" },
  { origNum: "052", id: "v10-mooncake", name: "中秋月饼", attempts: 2, reason: "小体量方圆糕点加圆角花边仍像普通点心盒/小蛋糕，辨识度不足，放弃" },
  { origNum: "060", id: "v10-anchor", name: "铁艺船锚", attempts: 2, reason: "正交暗灰竖梁配横杆与顶拱缺少圆弧锚爪，易读成铁门架/字母 T，放弃" },
  { origNum: "064", id: "v10-crescent-moon", name: "弯月与星", attempts: 2, reason: "竖立黄色折角 C 形缺少锐利弧尖，易读成黄色字母 C 或吊钩，放弃" },
  { origNum: "080", id: "v10-drum-kit", name: "红色架子鼓", attempts: 2, reason: "小件数下红白鼓体密排缺倾斜鼓面与细高镲架，易读成小型机器/仪表台，放弃" },
  { origNum: "081", id: "v10-trumpet", name: "金色小号", attempts: 2, reason: "水平黄直管缺中空大喇叭口与回流管，易读成订书机或玩具小火车，放弃" },
  { origNum: "082", id: "v10-gramophone", name: "复古留声机", attempts: 2, reason: "凸点朝上无法斜向前张开喇叭，朝上喇叭口读成路灯或奖杯，放弃" },
  { origNum: "088", id: "v10-coffee-cup", name: "热气咖啡杯", attempts: 3, reason: "红杯版像红椅子；改蓝圆杯+侧环后仍像蓝色消防栓/小水泵且无清晰中空杯口，放弃" },
  { origNum: "090", id: "v10-gameboy", name: "掌上游戏机（曾改 ID v10-handheld-console）", attempts: 2, reason: "竖版像冰箱；改横版宽屏并去商标 ID 后仍像条形音箱/收音机，放弃" },
  { origNum: "094", id: "v10-hourglass", name: "金色沙漏", attempts: 2, reason: "无透明圆锥玻璃件，双黄立柱夹不透明沙块易读成小凳子/迷你凉亭，放弃" },
];

const { selected } = selectDesigns(catalogue, "F");
const allF = selected.filter(r => r.candidate.series === "F");
const byId = new Map(allF.map(r => [r.candidate.model.id, r]));

// Verify all 23 Phase C items exist in current build
for (const it of PHASE_C_ITEMS) {
  if (!byId.has(it.id)) throw new Error("Missing Phase C item in Series F build: " + it.id);
}

// 1. Write Phase C strict answer key markdown
const keyLines: string[] = [
  "# 阶段 C 返工/小修专项盲看答案与严格自审表",
  "",
  "- **盲看纯编号总览图（仅含本次改动的 23 款，无任何文字名称）**：`evidence/gen/v10/contact-sheet-c.png`（编号 `C01`–`C23`）",
  "- **逐款前后对比图（含全部 23 款保留项 + 基础对照款 `011`）**：`evidence/gen/v10/phase-c-before-after-1.png`（`C01`–`C12` + `011` 基准对比）、`evidence/gen/v10/phase-c-before-after-2.png`（`C13`–`C23`）",
  "- **更新版手办底座 1:1 比例侧视图（14 款）**：`evidence/gen/v10/figure-stands-scale.png`",
  `- **最终系列 F 保留数**：**${allF.length}** 款（14 手办底座 + 14 实用小物 + ${allF.length - 28} 创意小造型；全库 **${181 + allF.length}** 张）`,
  `- **阶段 C 果断放弃数**：**${DROPPED_11.length}** 款（详情见下方放弃清单及 \`models/DROPPED.md\`）`,
  "",
  "## 严格自审规则执行表（只凭渲染图几何特征，必须给出 ≥2 处常见误读物不具备的图上可见特征）",
  "",
  "| 阶段 C 编号 | 原编号 | 改动类别 | 图纸 ID | 名称 | 件数 | 步数 | 使用的新模具（≤4 件） | 目标识别自审（纯看渲染图） | 最可能被看成的另一个常见物体 | 图上至少 2 处对方不具备的可见特征（缺一即判失败） |",
  "|---|---|---|---|---|---:|---:|---|---|---|---|",
];

PHASE_C_ITEMS.forEach((item, idx) => {
  const cNum = `C${String(idx + 1).padStart(2, "0")}`;
  const rec = byId.get(item.id)!;
  const m = rec.candidate.model;
  const newCounts = new Map<string, number>();
  for (const pl of m.steps.flat()) {
    if (V10_NEW_MOULDS.has(pl.part)) newCounts.set(pl.part, (newCounts.get(pl.part) ?? 0) + 1);
  }
  const newDesc = newCounts.size
    ? [...newCounts.entries()].map(([id, n]) => `\`${id}\`×${n}`).join("、")
    : "无（纯 41 类）";
  const r = item.review;
  keyLines.push(`| ${cNum} | ${r.origNum} | ${r.group} | \`${m.id}\` | ${m.name} | ${rec.stats.pieces} | ${rec.stats.steps} | ${newDesc} | ${r.target} | ${r.misread} | ${r.distinctFeatures} |`);
});

keyLines.push(
  "",
  "## 阶段 C 放弃清单（11 款，均已从索引与资产目录清除）",
  "",
  "| 原编号 | 原图纸 ID | 名称 | 尝试版数 | 放弃原因（严格自审不通过） |",
  "|---|---|---|---:|---|",
  ...DROPPED_11.map(d => `| ${d.origNum} | \`${d.id}\` | ${d.name} | ${d.attempts} | ${d.reason} |`),
  "",
);

fs.writeFileSync(path.join(outDir, "contact-sheet-c-key.md"), keyLines.join("\n"));

const server = await createServer({
  root,
  cacheDir: path.join(root, ".tmp/vite-v10-sheets-c"),
  publicDir: path.join(root, "web/public"),
  resolve: { alias: { "@core": path.join(root, "core") } },
  configFile: false,
  logLevel: "error",
  server: { host: "127.0.0.1", port: 0 },
});
await server.listen();

try {
  const browser = await chromium.launch({ channel: "chrome", args: ["--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    // 2. Numbered-only blind contact sheet containing ONLY the 23 Phase C modified/reworked/de-branded items
    {
      const cols = 5;
      const rows = Math.ceil(PHASE_C_ITEMS.length / cols);
      const page = await browser.newPage({ viewport: { width: 1620, height: rows * 308 + 110 }, deviceScaleFactor: 1 });
      const cellsHtml = PHASE_C_ITEMS.map((it, idx) => {
        const cNum = `C${String(idx + 1).padStart(2, "0")}`;
        const b64 = fs.readFileSync(path.join(root, "web/public/library", it.id, `${it.id}.png`)).toString("base64");
        return `<div class="cell"><span class="badge">${cNum}</span><img src="data:image/png;base64,${b64}" /></div>`;
      }).join("");
      await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #f7f8fa; font-family: "PingFang SC", -apple-system, sans-serif; padding: 24px; width: 1600px; }
        header { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 16px; color: #1f2933; }
        header h1 { font-size: 21px; font-weight: 700; }
        header span { font-size: 13px; color: #52606d; }
        .grid { display: grid; grid-template-columns: repeat(5, 296px); gap: 16px; }
        .cell { position: relative; width: 296px; height: 296px; background: #ffffff; border: 1px solid #d9e2ec; border-radius: 12px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
        .cell img { width: 276px; height: 276px; object-fit: contain; display: block; }
        .badge { position: absolute; top: 9px; left: 9px; background: #1f2933; color: #ffffff; font-size: 15px; font-weight: 700; padding: 3px 8px; border-radius: 7px; letter-spacing: 0.5px; }
      </style></head><body>
        <header>
          <h1>阶段 C 返工/小修专项盲看总览（仅编号 C01–C23 · 无名称）</h1>
          <span>仅含本次改形/去品牌/小修/重做保留项（23 款）· 答案与严格自审见 contact-sheet-c-key.md</span>
        </header>
        <div class="grid">${cellsHtml}</div>
      </body></html>`);
      await page.waitForTimeout(180);
      await page.locator("body").screenshot({ path: path.join(outDir, "contact-sheet-c.png") });
      await page.close();
    }

    // 3. Before-and-after comparison sheets for all 23 modified items (split into 2 clean pages so every render is crisp >= 210px)
    const beforeAfterPages = [
      {
        file: "phase-c-before-after-1.png",
        title: "阶段 C 逐款前后对比（1/2：冰箱贴底座 012–014、去品牌 2 款、小修项 7 款）",
        items: PHASE_C_ITEMS.slice(0, 12),
      },
      {
        file: "phase-c-before-after-2.png",
        title: "阶段 C 逐款前后对比（2/2：小修项 3 款、重做保留 8 款）",
        items: PHASE_C_ITEMS.slice(12),
      },
    ];
    for (const pg of beforeAfterPages) {
      const cols = 3;
      const rows = Math.ceil(pg.items.length / cols);
      const page = await browser.newPage({ viewport: { width: 1580, height: rows * 290 + 100 }, deviceScaleFactor: 1 });
      const cardsHtml = pg.items.map((it) => {
        const idx = PHASE_C_ITEMS.indexOf(it);
        const cNum = `C${String(idx + 1).padStart(2, "0")}`;
        const m = byId.get(it.id)!.candidate.model;
        const b64Before = fs.readFileSync(path.join(beforeDir, `${it.id}.png`)).toString("base64");
        const b64After = fs.readFileSync(path.join(root, "web/public/library", it.id, `${it.id}.png`)).toString("base64");
        return `<div class="pair">
          <div class="hdr">
            <span class="title">${cNum}（原 ${it.review.origNum}）· ${m.name}</span>
            <span class="grp">${it.review.group}</span>
          </div>
          <div class="imgs">
            <div class="box"><span class="tag old">阶段 B 旧版</span><img src="data:image/png;base64,${b64Before}"/></div>
            <div class="box"><span class="tag new">阶段 C 新版</span><img src="data:image/png;base64,${b64After}"/></div>
          </div>
        </div>`;
      }).join("");
      await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #f8fafc; font-family: "PingFang SC", -apple-system, sans-serif; padding: 20px; width: 1560px; }
        h1 { font-size: 19px; font-weight: 700; color: #0f172a; margin-bottom: 14px; }
        .grid { display: grid; grid-template-columns: repeat(3, 496px); gap: 16px; }
        .pair { background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 10px; }
        .hdr { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
        .title { font-size: 14px; font-weight: 700; color: #0f172a; }
        .grp { font-size: 11px; font-weight: 600; background: #e0f2fe; color: #0369a1; padding: 2px 7px; border-radius: 999px; }
        .imgs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .box { position: relative; height: 224px; background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; display: flex; align-items: center; justify-content: center; }
        .box img { max-width: 214px; max-height: 214px; object-fit: contain; display: block; }
        .tag { position: absolute; top: 6px; left: 6px; font-size: 11px; font-weight: 700; padding: 2px 6px; border-radius: 5px; }
        .old { background: #e2e8f0; color: #475569; }
        .new { background: #0284c7; color: #ffffff; }
      </style></head><body>
        <h1>${pg.title}</h1>
        <div class="grid">${cardsHtml}</div>
      </body></html>`);
      await page.waitForTimeout(180);
      await page.locator("body").screenshot({ path: path.join(outDir, pg.file) });
      await page.close();
    }

    // 4. Re-render true-scale side elevation for ALL 14 figure stands (including the 3 redesigned fridge stands!)
    const stands = allF.filter(r => r.candidate.model.id.startsWith("figstand-"));
    const standPayloads = stands.map(r => {
      const c = r.candidate;
      if (c.category !== "base" && c.category !== "display") throw new Error("expected stand candidate");
      const fp = c.figureFootprintCm!;
      const isFridge = c.category === "base";
      const flat = c.model.steps.flat();
      const deckTiles = flat.filter(pl => catalogue.parts.get(pl.part)?.kind === "tile");
      const deckTopLayers = deckTiles.length
        ? Math.min(...deckTiles.map(pl => pl.layer + 1))
        : (isFridge ? 11 : 2);
      let maxH = 0;
      for (const pl of flat) {
        const part = catalogue.parts.get(pl.part)!;
        maxH = Math.max(maxH, pl.layer + part.h);
      }
      const backdropAboveDeckCm = Number(((maxH - deckTopLayers) * 0.32).toFixed(1));
      const magnetHeightCm = c.category === "base" ? Number((c.magnet.heightPlates * 0.32).toFixed(1)) : 0;
      const magnetBottomCm = c.category === "base" ? Number((c.magnet.layer * 0.32).toFixed(1)) : 0;
      return {
        id: c.model.id,
        name: c.model.name,
        isFridge,
        pieces: r.stats.pieces,
        depthStuds: c.depth,
        fpWidthCm: fp.width,
        fpDepthCm: fp.depth,
        clearanceCm: c.figureClearanceCm ?? 10.5,
        tallBackdrop: !isFridge && Boolean(c.tallBackdrop),
        backdropAboveDeckCm,
        deckTopLayers,
        magnetBottomCm,
        magnetHeightCm,
        model: c.model,
      };
    });

    const url = server.resolvedUrls!.local[0] + "render/model-review.html";
    const page = await browser.newPage({ viewport: { width: 1560, height: 1850 }, deviceScaleFactor: 1 });
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.evaluate("window.__name = (f) => f");

    const sideHtml = await page.evaluate(async (standsData) => {
      const threeUrl = "/node_modules/three/build/three.module.js";
      const geomUrl = "/core/geometry.ts";
      const THREE = await import(/* @vite-ignore */ threeUrl);
      const { ldrawTransform } = await import(/* @vite-ignore */ geomUrl);
      const parts = (await (await fetch("/catalog/parts.json")).json()).parts;
      const colours = (await (await fetch("/catalog/colours.json")).json()).colours;
      const index = (await (await fetch("/web/public/meshes/index.json")).json()).parts;
      const partMap = new Map(parts.map((p: any) => [p.id, p]));
      const colourMap = new Map(colours.map((c: any) => [c.code, c]));
      const geoCache = new Map<string, any>();

      async function getGeo(id: string) {
        if (geoCache.has(id)) return geoCache.get(id);
        const info = index[id];
        const buf = await (await fetch("/web/public/meshes/" + info.file)).arrayBuffer();
        const f = new Float32Array(buf);
        const tn = info.tris * 9;
        const tri = new THREE.BufferGeometry();
        tri.setAttribute("position", new THREE.BufferAttribute(f.subarray(0, tn), 3));
        tri.computeVertexNormals();
        if (info.fixed.length) {
          let cursor = 0;
          const sorted = [...info.fixed].sort((a: any, b: any) => a.start - b.start);
          for (const [idx, fx] of sorted.entries()) {
            const start = fx.start * 3;
            const count = fx.count * 3;
            if (start > cursor) tri.addGroup(cursor, start - cursor, 0);
            tri.addGroup(start, count, idx + 1);
            cursor = start + count;
          }
          if (cursor < info.tris * 3) tri.addGroup(cursor, info.tris * 3 - cursor, 0);
        }
        const edge = new THREE.BufferGeometry();
        edge.setAttribute("position", new THREE.BufferAttribute(f.subarray(tn, tn + info.edges * 6), 3));
        const res = { tri, edge, info };
        geoCache.set(id, res);
        return res;
      }

      const pxPerCm = 24;
      const lduPerCm = 25;
      const viewWcm = 14.0;
      const viewHcm = 16.0;
      const canvasW = Math.round(viewWcm * pxPerCm);
      const canvasH = Math.round(viewHcm * pxPerCm);
      const halfW = (viewWcm * lduPerCm) / 2;
      const halfH = (viewHcm * lduPerCm) / 2;

      const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
      renderer.setPixelRatio(2);
      renderer.setSize(canvasW, canvasH);
      renderer.setClearColor(0xffffff, 0);

      const results: { id: string; dataUrl: string; groundYpx: number; deckTopYpx: number; deckCenterXpx: number; maxZXpx: number; standHeightCm: number; standDepthCm: number }[] = [];

      for (const s of standsData) {
        const rootGrp = new THREE.Group();
        rootGrp.rotation.x = Math.PI;
        for (const pl of s.model.steps.flat()) {
          const pd: any = partMap.get(pl.part);
          const g = await getGeo(pl.part);
          const code = pl.colour === "any" ? 71 : pl.colour;
          const col: any = colourMap.get(code);
          const { pos, matrix: m } = ldrawTransform(pd, pl);
          const mat4 = new THREE.Matrix4().set(m[0], m[1], m[2], pos[0], m[3], m[4], m[5], pos[1], m[6], m[7], m[8], pos[2], 0, 0, 0, 1);
          const grp = new THREE.Group();
          grp.matrixAutoUpdate = false;
          grp.matrix.copy(mat4);
          const matFor = (c: number) => {
            const mc: any = colourMap.get(c) ?? col;
            return new THREE.MeshStandardMaterial({
              color: new THREE.Color(mc.rgb), roughness: 0.55, metalness: 0, side: THREE.DoubleSide,
              polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
            });
          };
          const mats = g.info.fixed.length ? [matFor(code), ...g.info.fixed.map((fx: any) => matFor(fx.colour))] : matFor(code);
          grp.add(new THREE.Mesh(g.tri, mats));
          grp.add(new THREE.LineSegments(g.edge, new THREE.LineBasicMaterial({ color: code === 0 || code === 70 ? 0x9a9a9a : 0x111111 })));
          rootGrp.add(grp);
        }

        const scene = new THREE.Scene();
        scene.add(rootGrp);
        scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a96, 1.85));
        const dl = new THREE.DirectionalLight(0xffffff, 1.25);
        dl.position.set(450, 500, 300);
        scene.add(dl);
        rootGrp.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(rootGrp);
        const cx = (box.min.x + box.max.x) / 2;
        const cz = (box.min.z + box.max.z) / 2;
        const bottomY = box.min.y;
        const camCenterY = bottomY + (viewHcm / 2 - 1.1) * lduPerCm;
        const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 1, 4000);
        cam.position.set(cx + 900, camCenterY, cz);
        cam.up.set(0, 1, 0);
        cam.lookAt(cx, camCenterY, cz);
        renderer.render(scene, cam);

        const groundYpx = canvasH - 1.1 * pxPerCm;
        const deckTopCm = s.deckTopLayers * 0.32;
        const deckTopYpx = groundYpx - deckTopCm * pxPerCm;
        const deckCenterLduZ = (1 + (s.fpDepthCm / 0.8) / 2) * 20;
        const modelCenterLduZ = -cz;
        const deckCenterXpx = canvasW / 2 + ((deckCenterLduZ - modelCenterLduZ) / lduPerCm) * pxPerCm;
        const maxZLdu = s.depthStuds * 20;
        const maxZXpx = canvasW / 2 + ((maxZLdu - modelCenterLduZ) / lduPerCm) * pxPerCm;

        results.push({
          id: s.id,
          dataUrl: renderer.domElement.toDataURL("image/png"),
          groundYpx,
          deckTopYpx,
          deckCenterXpx,
          maxZXpx,
          standHeightCm: Number(((box.max.y - box.min.y) / lduPerCm).toFixed(1)),
          standDepthCm: Number((s.depthStuds * 0.8).toFixed(1)),
        });
      }
      return { results, pxPerCm, canvasW, canvasH };
    }, standPayloads);

    const panels = standPayloads.map((s, idx) => {
      const r = sideHtml.results[idx];
      const pxPerCm = sideHtml.pxPerCm;
      const figH = 9.0 * pxPerCm;
      const figW = 4.2 * pxPerCm;
      const clearY = r.deckTopYpx - s.clearanceCm * pxPerCm;
      const figBaseY = r.deckTopYpx;
      const figX = r.deckCenterXpx;
      const deckWpx = s.fpDepthCm * pxPerCm;
      const deckLeftX = figX - deckWpx / 2;
      const deckRightX = figX + deckWpx / 2;
      const headR = figH * 0.25;
      const headCy = figBaseY - figH + headR;
      const bodyTop = headCy + headR * 0.82;
      const bodyH = figBaseY - bodyTop;
      const fridgeWallSvg = s.isFridge ? `
        <rect x="${r.maxZXpx}" y="12" width="18" height="${sideHtml.canvasH - 22}" fill="#e2e8f0" stroke="#94a3b8" stroke-width="1.2"/>
        <text x="${r.maxZXpx + 9}" y="115" text-anchor="middle" font-size="10" fill="#475569" writing-mode="tb">冰箱门</text>
        <rect x="${r.maxZXpx - 4}" y="${r.groundYpx - (s.magnetBottomCm + s.magnetHeightCm) * pxPerCm}" width="4" height="${s.magnetHeightCm * pxPerCm}" fill="#dc2626" rx="1"/>
      ` : "";
      const pillCls = s.isFridge ? "fridge" : s.tallBackdrop ? "tall" : "desk";
      const pillTxt = s.isFridge ? "斜撑冰箱贴 · 承重待实测" : s.tallBackdrop ? `高背景 ${s.backdropAboveDeckCm}cm` : "桌面手办台";
      return `<div class="card">
        <div class="head">
          <div>
            <h2>${String(idx + 1).padStart(2, "0")}. ${s.name}</h2>
            <p class="sub">${s.pieces} 件 · 净面 ${s.fpWidthCm}×${s.fpDepthCm} cm${s.tallBackdrop ? ` · 背高 ${s.backdropAboveDeckCm} cm` : ""}</p>
          </div>
          <span class="pill ${pillCls}">${pillTxt}</span>
        </div>
        <div class="stage" style="width:${sideHtml.canvasW}px;height:${sideHtml.canvasH}px;">
          <img class="model" src="${r.dataUrl}" width="${sideHtml.canvasW}" height="${sideHtml.canvasH}" />
          <svg class="overlay" viewBox="0 0 ${sideHtml.canvasW} ${sideHtml.canvasH}" width="${sideHtml.canvasW}" height="${sideHtml.canvasH}">
            <line x1="8" y1="${r.groundYpx}" x2="${sideHtml.canvasW - 8}" y2="${r.groundYpx}" stroke="#94a3b8" stroke-width="1" stroke-dasharray="4 3"/>
            ${fridgeWallSvg}
            <line x1="10" y1="${clearY}" x2="${sideHtml.canvasW - 10}" y2="${clearY}" stroke="#0284c7" stroke-width="1.2" stroke-dasharray="5 3"/>
            <text x="12" y="${clearY - 4}" font-size="9.5" font-weight="600" fill="#0369a1">净空 ${s.clearanceCm} cm</text>
            ${s.tallBackdrop ? `<line x1="10" y1="${r.deckTopYpx - 6.0 * pxPerCm}" x2="${sideHtml.canvasW - 10}" y2="${r.deckTopYpx - 6.0 * pxPerCm}" stroke="#7c3aed" stroke-width="1" stroke-dasharray="3 3"/><text x="${sideHtml.canvasW - 14}" y="${r.deckTopYpx - 6.0 * pxPerCm - 3}" text-anchor="end" font-size="9" font-weight="700" fill="#6d28d9">6.0cm 高背线</text>` : ""}
            <g opacity="0.88">
              <path d="M ${figX - figW * 0.28} ${bodyTop} Q ${figX - figW * 0.44} ${bodyTop + bodyH * 0.55} ${figX - figW * 0.34} ${figBaseY - 3} L ${figX - figW * 0.34} ${figBaseY} L ${figX + figW * 0.34} ${figBaseY} L ${figX + figW * 0.34} ${figBaseY - 3} Q ${figX + figW * 0.44} ${bodyTop + bodyH * 0.55} ${figX + figW * 0.28} ${bodyTop} Z" fill="rgba(14,165,233,0.18)" stroke="#0284c7" stroke-width="1.5" stroke-dasharray="4 2"/>
              <circle cx="${figX}" cy="${headCy}" r="${headR}" fill="rgba(14,165,233,0.20)" stroke="#0284c7" stroke-width="1.5" stroke-dasharray="4 2"/>
              <text x="${figX}" y="${headCy + 3}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0369a1">9cm 手办</text>
            </g>
            <line x1="${deckLeftX}" y1="${r.groundYpx + 14}" x2="${deckRightX}" y2="${r.groundYpx + 14}" stroke="#d97706" stroke-width="1.5"/>
            <text x="${figX}" y="${r.groundYpx + 25}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#b45309">净深 ${s.fpDepthCm} cm</text>
          </svg>
        </div>
      </div>`;
    }).join("");

    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { background: #f8fafc; font-family: "PingFang SC", -apple-system, sans-serif; padding: 24px; width: 1520px; }
      header { margin-bottom: 18px; }
      header h1 { font-size: 21px; color: #0f172a; margin-bottom: 5px; }
      header p { font-size: 13px; color: #475569; }
      .grid { display: grid; grid-template-columns: repeat(4, 356px); gap: 16px; }
      .card { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 10px 10px 6px; }
      .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 6px; margin-bottom: 4px; }
      .head h2 { font-size: 13px; color: #0f172a; }
      .sub { font-size: 11px; color: #64748b; margin-top: 2px; }
      .pill { font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 999px; white-space: nowrap; }
      .pill.desk { background: #e0f2fe; color: #0369a1; }
      .pill.tall { background: #ede9fe; color: #6d28d9; }
      .pill.fridge { background: #fef3c7; color: #b45309; }
      .stage { position: relative; margin: 0 auto; }
      .stage img, .stage svg { position: absolute; left: 0; top: 0; }
    </style></head><body>
      <header>
        <h1>14 款盲盒手办底座 · 阶段 C 更新版 1:1 比例侧视图（含 012–014 轮廓改形）</h1>
        <p>所有图统一正交比例尺（24 px = 1 cm），蓝色虚线为 9.0 cm 标准盲盒手办，011–014 四款冰箱贴悬挑底座轮廓已明确区分（基础/高拱门/前阳台护栏/斜坡机甲侧翼）。</p>
      </header>
      <div class="grid">${panels}</div>
    </body></html>`);
    await page.waitForTimeout(200);
    await page.locator("body").screenshot({ path: path.join(outDir, "figure-stands-scale.png") });
    await page.close();
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
console.log("Generated Phase C deliverables: contact-sheet-c.png, phase-c-before-after-{1,2}.png, contact-sheet-c-key.md, figure-stands-scale.png");
