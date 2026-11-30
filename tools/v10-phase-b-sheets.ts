// Generate Phase B visual review artifacts:
// 1. evidence/gen/v10/contact-sheet-b-{1..4}.png (unnamed, numbered-only blind sheets, <= 30 cells each, 272px/cell)
// 2. evidence/gen/v10/contact-sheet-b-key.md (answer key + dual-column self-review: target vs most plausible misread)
// 3. evidence/gen/v10/figure-stands-scale.png (true-scale side elevation for all 14 stands with 9.0 cm figure silhouette)
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";
import { catalogue, root } from "../models/src/lib";
import { selectDesigns } from "../models/gen/selection";
import { V10_NEW_MOULDS } from "../core/library-checks";

const outDir = path.join(root, "evidence/gen/v10");
fs.mkdirSync(outDir, { recursive: true });

interface DualReview {
  target: string;
  misread: string;
}

const REVIEWS: Record<string, DualReview> = {
  // ---- 14 Blind-Box Figure Stands ----
  "figstand-desk-garden-m": {
    target: "绿草围栏配高耸白色花园拱门与小花的手办展示台（背高 ≥6 cm）",
    misread: "迷你秋千架或公园小门（带宽大光面站台，仍以底座为主）",
  },
  "figstand-desk-stage-l": {
    target: "宽大白色光面舞台配一圈黑边、彩灯与红蓝低背景的大号手办台",
    misread: "小型演出看台或拳击台（宽阔平展光面清晰指向手办台）",
  },
  "figstand-desk-cloud-m": {
    target: "天蓝边框配白色阶梯云朵背墙和星星的中号梦幻手办台",
    misread: "小泳池或蓝白浅托盘（后侧白阶云朵和黄星区分出展示背墙）",
  },
  "figstand-desk-tree-m": {
    target: "棕色立干与高耸绿冠红果大树靠背的林间手办台（背高 ≥6 cm）",
    misread: "角亭花坛（右侧明显的大树干与蓬松红果树冠易辨认）",
  },
  "figstand-desk-gateway-m": {
    target: "黑脚双红柱、金色匾额与双层红横梁的鸟居红门手办台（背高 ≥6 cm）",
    misread: "迷你足球门或牌坊（经典红黑鸟居双横梁特征鲜明）",
  },
  "figstand-desk-window-m": {
    target: "暖棕木台配高耸白色双格窗框和蓝天窗楣的飘窗手办台（背高 ≥6 cm）",
    misread: "画框或镜框支架（带底部窗台与双格竖棂，飘窗感强）",
  },
  "figstand-desk-corner-m": {
    target: "深灰 L 形转角墙配红黄拼色挂画的画廊角落手办台",
    misread: "转角书挡或墙角收纳盒（底部 8×6 完整光面平台明确是展示台）",
  },
  "figstand-desk-curtain-l": {
    target: "深红两侧落地帷幕配金顶灯箱的复古高舞台大号手办台（背高 ≥6 cm）",
    misread: "木偶戏台或电影银幕框（大面积光面台板明示放手办用）",
  },
  "figstand-desk-castle-l": {
    target: "灰石城墙垛口配双侧高耸蓝尖顶角楼的城堡大号手办台（背高 ≥6 cm）",
    misread: "城堡大门摆件（前方 10×8 宽阔平整光面明显供手办站立）",
  },
  "figstand-desk-space-l": {
    target: "深灰底座配白橙舱壁、散热格栅与青蓝信号灯的太空舱手办台（背高 ≥6 cm）",
    misread: "机甲维修库门框（舱门内阔大蓝灰光面平台专供手办站立）",
  },
  "figstand-fridge-bracket-m": {
    target: "蓝灰光面托台配厚背墙与底部双斜撑的冰箱贴手办架（承重待实物验证）",
    misread: "迷你墙面置物架（本身正是冰箱贴托架用途，读法一致）",
  },
  "figstand-fridge-arch-m": {
    target: "奶白砂色托台配后背白拱廊装饰的冰箱贴手办架（承重待实物验证）",
    misread: "欧式窗台挂架（光面托台 + 贴壁背墙清晰指向承托底座）",
  },
  "figstand-fridge-balcony-m": {
    target: "深红木色护栏配前角小花装饰的花窗阳台冰箱贴手办架（承重待实物验证）",
    misread: "窗台小花架（8×6 光面台面清晰表明站放手办）",
  },
  "figstand-fridge-wing-m": {
    target: "黑黄警戒配色配金属格栅护翼的机甲风冰箱贴手办架（承重待实物验证）",
    misread: "工业托盘或无人机停机坪（黑黄机甲停机台与手办展示高度契合）",
  },

  // ---- 14 Practical Utilities ----
  "v10-util-card-stand": {
    target: "蓝白前挡槽配斜坡靠背的名片/拍立得照片立架",
    misread: "小滑梯或斜坡台阶（前方留出 1 凸点光面插槽，桌面立卡用途直观）",
  },
  "v10-util-ring-dish": {
    target: "灰边粉底浅盘配中央金色锥柱的戒指耳钉小物托盘",
    misread: "小蜡烛托盘（中柱光滑锥形且四周浅盘平整，套戒指很自然）",
  },
  "v10-util-watch-stand": {
    target: "黑灰立柱托起顶部沙色斜角横梁的手表T形立架",
    misread: "铁砧或小锤子底座（T 形圆润顶梁与底层浅盘符合手表架造型）",
  },
  "v10-util-coaster": {
    target: "8×8 全光面蓝白交错几何拼色马克杯垫",
    misread: "像素地板砖（厚度适中且全光面无凸点，放水杯不易晃）",
  },
  "v10-util-key-hook": {
    target: "棕木双立柱配两个上翘金色挂钩和底层托盘的桌面钥匙挂架",
    misread: "迷你壁炉架（顶部双黄钩带防滑上翘尖，挂钥匙/门卡直观）",
  },
  "v10-util-earbud-dock": {
    target: "白墙青底、前方居中大开口的蓝牙耳机盒桌面收纳座",
    misread: "小沙发或浅笔盒（前口留宽槽方便单手拿取与过线）",
  },
  "v10-util-memo-stand": {
    target: "棕壁黄边、前缘低口敞开的 10×8 便签纸收纳盒",
    misread: "小沙盘或围栏空地（前缘豁口专为抽拿便签设计）",
  },
  "v10-util-glasses-rest": {
    target: "带深色眉眼和突出橙色鼻梁的笑脸眼镜鼻托立架",
    misread: "摩艾石像小人头（正因像带高鼻梁的人脸，架上眼镜极具趣味）",
  },
  "v10-util-pen-bridge": {
    target: "黑橙三道矮楞隔出两道光滑横槽的双笔横卧架",
    misread: "迷你铁轨或小搓衣板（两道 1 凸点宽光面槽稳稳卡住钢笔）",
  },
  "v10-util-cable-comb": {
    target: "红黄蓝绿四色分标、三条独立理线槽的桌面理线梳",
    misread: "彩色琴键或小木琴（深灰高齿槽明示卡数据线用途）",
  },
  "v10-util-sticky-cube": {
    target: "绿白相间三层交错加固的 6×6 迷你回形针杂物方盒",
    misread: "迷你花盆（方正深腔与鲜绿白条纹，桌面收杂物很顺手）",
  },
  "v10-util-phone-dock": {
    target: "深灰阶梯斜靠背配前方居中充电留空双挡块的手机支架",
    misread: "迷你看台台阶（前挡中间留出充电线空槽，斜靠手机结构典型）",
  },
  "v10-util-fridge-clip": {
    target: "红白条纹高背墙配前方浅挡槽的磁吸迷你冰箱托架",
    misread: "小沙发椅（贴冰箱后背墙受力、前槽夹便签或放钥匙）",
  },
  "v10-util-coin-tray": {
    target: "暖棕木框、白色光面底且四角圆润（25269）的玄关零钱盘",
    misread: "画框或小托盘（浅边圆角，玄关随手丢零钱口红很自然）",
  },

  // ---- 16 Phase A Creative Builds (with 6 fixes!) ----
  "v10-crab": {
    target: "白色眼柄黑眼珠、张开双红钳和橘色蟹腿的红钳小螃蟹",
    misread: "红甲虫（两侧四条蟹腿与前伸双螯极具螃蟹特征）",
  },
  "v10-lantern": {
    target: "底部金色垂坠流苏、饱满红身、上下收口金环加拱形提手的中秋红灯笼",
    misread: "红酒坛（加拱形黑提手与细长金流苏后，灯笼感已压倒花瓶/坛子）",
  },
  "v10-panda": {
    target: "黑白坐姿、正面印刷黑眼圈和圆黑耳朵的坐姿小熊猫",
    misread: "黑白企鹅（圆耳、黑肩带与黑脚掌明确是熊猫）",
  },
  "v10-cat": {
    target: "竖立尖三角耳、白胡须、粉鼻尖和翘尾的橘色小奶猫",
    misread: "小狐狸（两侧白胡须 + 坐姿粉鼻小猫脸，橘猫识别占优）",
  },
  "v10-fish": {
    target: "立在蓝海浪上的橘白条纹流线身形与上下分叉尾的小丑鱼",
    misread: "橘色小鸟（蓝水底座、白竖条与分叉鱼尾明确是小丑鱼）",
  },
  "v10-jellyfish": {
    target: "粉色圆弧伞盖悬在 4 条清晰分离的粉白细长垂坠触手上的发光小水母",
    misread: "粉色小凉亭（蓝水底座 + 细长粉白交错垂须 + 圆润粉伞盖，水母特征强）",
  },
  "v10-witch-hat": {
    target: "宽黑帽檐配橙带金扣和高尖黑锥顶的万圣女巫帽",
    misread: "黑色路障锥（宽黑平檐 + 橙色帽带金扣指向女巫帽）",
  },
  "v10-pizza-slice": {
    target: "三角形金黄芝士、棕色圆边饼皮、红香肠圆片与绿罗勒叶的芝士披萨角",
    misread: "黄色三角旗（红圆香肠片与棕弧饼边一眼是披萨）",
  },
  "v10-ufo": {
    target: "银灰飞碟盘顶着亮绿圆舱盖、彩灯和蓝光束的外星飞碟",
    misread: "彩色陀螺（悬浮蓝光柱与绿舱盖经典飞碟造型）",
  },
  "v10-retro-tv": {
    target: "棕木外壳居中大青蓝屏幕、右侧红旋钮与顶上双细锥兔耳天线的复古小电视",
    misread: "老式收音机（4 凸点宽大发光青蓝屏幕和兔耳天线明确指向电视机）",
  },
  "v10-sushi": {
    target: "黑托盘上白饭团盖橘色三文鱼与黑海苔带，旁配芥末姜片的三文鱼寿司",
    misread: "拼色小蛋糕（黑盘、黑海苔腰带、绿芥末与粉姜片组合极具寿司辨识度）",
  },
  "v10-bday-crown": {
    target: "细中空金环、四尖塔间凹口与红蓝宝石的生日小皇冠",
    misread: "金色小围栏（四角尖锥与下凹弧口+红蓝宝石显著弱化城堡感，呈现皇冠）",
  },
  "v10-saturn": {
    target: "黑太空架托起饱满 4×4 橙球与连续闭合宽薄浅棕金星环的光环土星",
    misread: "橙色小陀螺（大球配连续水平宽环与黑支架，典型土星比例）",
  },
  "v10-steam-train": {
    target: "红排障器、黑锅炉、黄烟囱冒白汽与红蓝驾驶室的复古蒸汽小火车",
    misread: "红黑拖拉机（前斜排障器、烟囱白汽与三组车轮明确是火车头）",
  },
  "v10-xylophone": {
    target: "棕木琴架上排列红橙黄绿青蓝渐变音条与红头琴槌的彩虹小木琴",
    misread: "彩色键盘或楼梯（长短渐变彩虹条 + 侧面圆头琴槌一眼是木琴）",
  },
  "v10-trophy": {
    target: "黑底座托起上宽下窄金色杯身与双侧小耳的冠军金奖杯",
    misread: "金色高脚杯（双侧杯耳与厚实黑颁奖底座指向冠军奖杯）",
  },

  // ---- 58 Phase B New Creative Builds ----
  "v10-popsicle": {
    target: "木色棍棒托起绿白粉三层圆顶冰体的彩虹小冰棒",
    misread: "粉绿指示牌（短木棍 + 三色圆角冰块比例贴近冰棒）",
  },
  "v10-onigiri": {
    target: "绿竹叶垫上饱满三角白饭团配前底黑海苔片的海苔饭团",
    misread: "白色小帐篷（绿竹叶垫底 + 前底居中窄黑海苔贴片，饭团特征占优）",
  },
  "v10-hotdog": {
    target: "白盘上对开沙色面包夹长条深红香肠与鲜黄芥末条的芥末小热狗",
    misread: "红色小火车车厢（面包夹深红两头露出的香肠+鲜黄芥末清晰是热狗）",
  },
  "v10-ramen": {
    target: "红边黑碗盛满黄面、粉白鱼板与绿葱花并横架一双木筷的拉面小碗",
    misread: "带木桥的小方盒（碗沿横架的木筷 + 粉鱼板绿葱花指向拉面碗）",
  },
  "v10-fries": {
    target: "带黄徽标的红色薯条盒内参差竖满金黄薯条的脆皮薯条盒",
    misread: "红底黄皇冠（红盒装高低错落的粗黄条一眼是麦当劳风薯条）",
  },
  "v10-fried-egg": {
    target: "带长柄黑色平底锅中煎着白蛋白与亮黄蛋黄的平底锅煎蛋",
    misread: "黑色勺子盛汤圆（宽平黑锅 + 白蛋白黄蛋黄一眼是煎蛋）",
  },
  "v10-firecracker": {
    target: "红筒缠金环、两侧配小炮与顶燃橙火花的春节新春爆竹",
    misread: "红黄小城堡（红圆筒金环 + 顶火花呈现经典爆竹）",
  },
  "v10-mooncake": {
    target: "红漆盘中圆角花边（25269）带金色印章的烤金黄中秋月饼",
    misread: "方饼干或奶油蛋糕（红盘 + 焦糖棕花边 + 中央金印贴近月饼）",
  },
  "v10-santa-sleigh": {
    target: "金色翘头双雪橇滑轨、鲜红车厢装载绿蓝礼物的圣诞雪橇",
    misread: "红色小雪地摩托（翘头金滑轨 + 红厢礼物是典型圣诞雪橇）",
  },
  "v10-xmas-wreath": {
    target: "白底座立起的中空绿叶圆环，顶系红蝴蝶结并点缀红果的圣诞花环",
    misread: "绿色小画框（双色绿叶圆角环 + 顶红结 + 红冬青果指向圣诞花环）",
  },
  "v10-ghost": {
    target: "黑夜底板上悬空飘浮、分离黑眼与伸出双臂的万圣小幽灵",
    misread: "白色小机器人（底部镂空飘浮感 + 纯白圆润幽灵头 + 分离黑眼）",
  },
  "v10-bday-cupcake": {
    target: "青蓝褶皱托杯上挤满粉色奶油、点缀红莓与点燃蜡烛的奶油纸杯蛋糕",
    misread: "甜筒冰淇淋（扁宽纸托杯 + 顶插生日蜡烛火苗明确是纸杯蛋糕）",
  },
  "v10-whale": {
    target: "白肚皮圆额蓝身、翘起大尾鳍且头顶喷出蓝白水柱的喷水蓝鲸",
    misread: "蓝色小飞机（头顶蓝白喷泉水柱与白肚圆头明确指向蓝鲸）",
  },
  "v10-starfish": {
    target: "沙滩底座上五角放射展开的橙黄色海滩大海星",
    misread: "橙色齿轮或花朵（沙色沙滩底 + 五角橙星一眼是海星）",
  },
  "v10-octopus": {
    target: "蓝海面上展开带黄吸盘触手、配正面印刷双眼与圆顶的八爪小章鱼",
    misread: "橙色小蜘蛛（蓝海水底座 + 黄色吸盘 + 圆润光滑橙圆顶一眼是章鱼）",
  },
  "v10-anchor": {
    target: "蓝底上立起的深灰十字横杆、长铁柄与上翘双爪的铁艺船锚",
    misread: "黑色十字架或路灯（底部对称上翘尖爪明确是船锚）",
  },
  "v10-shell-pearl": {
    target: "蓝色海面上微张粉色扇壳、内藏一颗光滑大白珍珠（30367）的珍珠贝壳",
    misread: "粉色首饰盒（圆润大白球嵌在粉贝壳内，孩子一眼认出珍珠贝壳）",
  },
  "v10-satellite": {
    target: "黑色支架托起金色探测器、展开双侧蓝太阳能帆板与白雷达盘的太阳能卫星",
    misread: "蓝色小飞机（金色核心舱 + 扁平蓝太阳能板 + 顶白雷达盘经典卫星造型）",
  },
  "v10-lunar-rover": {
    target: "四轮黑胎、银灰底盘、金仪器箱配前相机杆与白雷达盘的月球探险车",
    misread: "遥控小越野车（顶白雷达盘 + 金仪器箱具有典型月球车特征）",
  },
  "v10-crescent-moon": {
    target: "夜蓝底座上金色 C 形大弯月旁伴一颗闪亮小白星的弯月与星",
    misread: "黄色字母 C（深蓝夜空底配独立小星，清晰构成弯月与星）",
  },
  "v10-mini-shuttle": {
    target: "黑隔热腹、白色大三角翼、竖尾翼和橙尾焰的航天飞机",
    misread: "白色战斗机（黑鼻尖隔热腹 + 粗大白三角翼与高尾翼明显是航天飞机）",
  },
  "v10-alien-bot": {
    target: "蓝宇航服、亮绿脑袋正中镶一颗大印刷独眼（3005pe1）与双天线的独眼外星人",
    misread: "绿色小机器人（亮绿头顶双锥天线 + 正中独眼极具玩具总动员外星人既视感）",
  },
  "v10-fire-truck": {
    target: "红白条纹车体、蓝色警灯与车顶白色伸缩云梯的消防云梯车",
    misread: "红色大巴车（蓝闪警灯 + 顶部灰白长云梯明确是消防车）",
  },
  "v10-yellow-taxi": {
    target: "亮黄车身、青蓝车窗与车顶白色灯牌的黄色出租车",
    misread: "黄色私家车（车顶醒目的白顶灯牌一眼是出租车）",
  },
  "v10-biplane": {
    target: "上下双层宽红机翼、木色翼撑与前螺旋桨的复古红色双翼机",
    misread: "红色单翼机（清晰隔开的上下双层宽翼 + 翼间双柱是双翼机标志）",
  },
  "v10-tugboat": {
    target: "蓝波面上红黑船壳、白驾驶舱与黄黑烟囱的港口拖船",
    misread: "水上小房子（尖船头 + 蓝浪尾波 + 黄黑烟囱明确是港口拖船）",
  },
  "v10-scooter": {
    target: "灰路面上青蓝车体、棕皮坐垫、双把横杆与黄圆头灯的复古踏板车",
    misread: "蓝色独轮车或小马（前后双黑轮 + 挡风板 + 棕座垫与圆头灯像韦士帕踏板车）",
  },
  "v10-excavator": {
    target: "黑履带、黄机身青蓝驾驶室与前伸机械臂连着灰铲斗的黄色挖掘机",
    misread: "黄色推土机（带侧置黄机械臂伸向低位灰挖斗，挖掘机特征鲜明）",
  },
  "v10-chick": {
    target: "裂口白蛋壳中探出分离黑眼与橙尖嘴的破壳小黄鸡",
    misread: "黄房子被白围墙围住（锯齿裂白壳 + 分离黑眼橙尖嘴一眼是破壳小鸡）",
  },
  "v10-frog": {
    target: "绿荷叶配粉荷花上蹲坐、顶着一对大圆眼（98138p07）和红嘴的荷叶小青蛙",
    misread: "绿色乌龟（高耸大圆眼与绿荷叶粉花明确指向青蛙）",
  },
  "v10-fox": {
    target: "黑爪橙毛白胸、长白吻尖、黑尖耳与白尖大尾巴的森林小红狐",
    misread: "橘猫或柴犬（黑脚掌、黑尖耳与长白尖尾极具红狐特征）",
  },
  "v10-owl": {
    target: "绿树枝上棕羽浅腹、正面一对大圆印刷眼（3005pe1）夹橙尖喙与耳簇的猫头鹰",
    misread: "棕色小熊（正中橙尖喙 + 绿树枝爪子 + 羽簇大圆眼一眼是猫头鹰）",
  },
  "v10-ladybug": {
    target: "绿叶上圆黑小头配宽大鲜红拱背与清晰分距黑斑点的七星小瓢虫",
    misread: "红黑小汽车（绿叶底座 + 圆拱红壳黑点呈现鲜明瓢虫感）",
  },
  "v10-bee": {
    target: "悬停在绿草粉花上、黄黑相间条纹身与展开白翅膀的采蜜小蜜蜂",
    misread: "黄黑小飞机（胖条纹身躯 + 绿草粉花场景清晰指向小蜜蜂）",
  },
  "v10-guitar": {
    target: "黑架上沙棕吉他共鸣箱、黑色音孔与修长棕琴颈的木质小吉他",
    misread: "棕色瓶子或烟囱（宽扁共鸣箱 + 中央黑音孔 + 细长琴颈拨弦钮像吉他）",
  },
  "v10-drum-kit": {
    target: "灰地毯上红白大底鼓、白色小军鼓与高挑金色吊镲的红色架子鼓",
    misread: "迷你机器工作台（白鼓面红底鼓 + 细杆金圆吊镲组合明确是架子鼓）",
  },
  "v10-trumpet": {
    target: "黑底座上金色长号管、三颗白色活塞键与前端大喇叭口的金色小号",
    misread: "金色小手枪或水龙头（三颗并排白按键与前扩喇叭口具铜管乐器辨识度）",
  },
  "v10-gramophone": {
    target: "深棕木箱上放着黑胶唱片配红标、后立金色大锥形号角（3942）的复古留声机",
    misread: "台灯或金灯塔（黑胶红芯圆盘 + 侧置金大喇叭明确是留声机）",
  },
  "v10-basketball-hoop": {
    target: "木地板上立起黑支架、白篮板带红方框与前伸橙篮筐配小篮球的街头篮球架",
    misread: "白色红心路标（白板红框 + 橙圈篮筐 + 地下橙球一眼是篮球架）",
  },
  "v10-skateboard": {
    target: "四颗黑小轮配灰桥架、红黄蓝涂鸦拼色翘头板面的涂鸦滑板",
    misread: "彩色小平板车（细窄对称翘头彩板配四轮明显是滑板）",
  },
  "v10-bowling": {
    target: "木色球道上三角排列三支白身红颈保龄球瓶与一颗黑球的保龄球瓶组",
    misread: "迷你棋盘与白棋子（红圈细颈白瓶 + 大黑球滚道经典保龄球场景）",
  },
  "v10-dumbbell": {
    target: "青绿健身垫上两端对称黑灰大配重块连银灰握杆的健身哑铃",
    misread: "迷你双塔桥（绿瑜伽垫 + 粗壮两端黑杠铃片与中间银杆清晰是哑铃）",
  },
  "v10-camera": {
    target: "白壳前吐相纸、中嵌彩虹横条、配圆镜头（14769）与红快门的复古拍立得",
    misread: "小电视或收银机（经典白壳彩虹条 + 前吐白照片 + 圆镜头一眼是拍立得）",
  },
  "v10-coffee-cup": {
    target: "白杯碟上带明显左侧镂空 C 形杯把、盛黑咖啡并冒白汽的热气咖啡杯",
    misread: "红砖小灶台（外露 C 形杯把 + 顶棕液面与白汽清晰是咖啡杯）",
  },
  "v10-alarm-clock": {
    target: "银脚鲜红机身、白表盘与顶上一对金色双铃的双铃小闹钟",
    misread: "红房子双烟囱（正面大白盘 + 顶部成对金圆铃铛一眼是小闹钟）",
  },
  "v10-gameboy": {
    target: "经典浅灰机身、黑框亮绿竖屏配左黑十字键与右红按钮的掌上游戏机",
    misread: "迷你冰箱或绿门大楼（经典灰壳 + 绿屏 + 红黑按键还原 Game Boy）",
  },
  "v10-spinning-top": {
    target: "白盘上红蓝黄环纹宽大转盘顶着细长红白捻柄的彩虹小陀螺",
    misread: "彩色小蛋糕（尖底立姿 + 彩色同心圆盘 + 顶细捻柄明确是陀螺）",
  },
  "v10-rocking-horse": {
    target: "棕弧木摇板托起沙色小马、鲜红马鞍与棕鬃毛尾巴的摇摇小木马",
    misread: "棕木小骆驼（弯翘底部摇板 + 红鞍座明显是儿童摇摇木马）",
  },
  "v10-teddy-bear": {
    target: "暖棕坐姿身形、沙色脚掌嘴吻、红领结与双圆耳的泰迪小熊",
    misread: "棕色小狗（圆圆顶耳 + 坐姿肉垫与红领结清晰指向泰迪熊）",
  },
  "v10-hourglass": {
    target: "上下棕木盖、双金铜立柱与中央锥形沙堆的金色沙漏",
    misread: "棕色小凉亭或茶几（上下对称木框 + 中心沙锥呈现沙漏结构）",
  },
  "v10-tulip-pot": {
    target: "橙红陶盆种着绿叶花茎与杯状红瓣黄芯花朵的郁金香盆栽",
    misread: "红色火炬（陶盆、对称绿叶与杯状红花朵明确是郁金香）",
  },
  "v10-sunflower": {
    target: "棕陶盆中长高茎、顶着棕花盘与一圈亮黄花瓣的向日葵盆栽",
    misread: "黄色交通指示牌（花盆绿叶 + 棕心黄瓣一眼是向日葵）",
  },
  "v10-bonsai": {
    target: "深灰浅盆中弯曲棕干托起绿叶与粉白樱花（24866）云片的樱花小盆景",
    misread: "粉色小餐桌（扁盆、Z 形弯干与粉白花朵明确是樱花盆景）",
  },
  "v10-windmill": {
    target: "绿草地上白塔红顶、前挂醒目沙棕十字风车翼的荷兰小风车",
    misread: "红顶小灯塔（正面大幅横向与竖向十字风翼一眼是风车）",
  },
  "v10-torii-mini": {
    target: "沙地上黑石脚、双红柱、金匾额与黑顶双层红横梁的迷你红鸟居",
    misread: "红色秋千架（经典双横梁黑顶与中间金匾一眼是日式红鸟居）",
  },
  "v10-treasure-chest": {
    target: "黑铁箍棕木箱掀开箱盖、满满露出金币与红宝石的海盗藏宝箱",
    misread: "棕色小钢琴（掀盖露出金圆币与红宝石，藏宝箱氛围拉满）",
  },
  "v10-campfire": {
    target: "绿草地灰石圈内架起交叉木柴与红橙黄三色熊熊火苗的露营小篝火",
    misread: "红黄花坛（灰石圈 + 交叉棕木柴 + 尖锥红橙黄火苗明确是篝火）",
  },
  "v10-rainbow-cloud": {
    target: "蓝底两端两朵蓬松小白云之间跨起红橙黄绿蓝五色彩虹拱的彩虹小云朵",
    misread: "彩色小桥（两朵蓬松白圆云配五色弧拱一眼是彩虹与云）",
  },
};

const { selected } = selectDesigns(catalogue, "F");
const allF = selected.filter(r => r.candidate.series === "F");
if (allF.length !== 102) throw new Error(`Expected 102 Series F models, got ${allF.length}`);

// Verify every single model has a dual-column review
for (const r of allF) {
  if (!REVIEWS[r.candidate.model.id]) {
    throw new Error("Missing dual-column self-review for: " + r.candidate.model.id);
  }
}

// 1. Write complete answer key markdown with dual-column self-review
const keyLines: string[] = [
  "# 阶段 B 盲看总览答案与双栏自审表（102 个全新系列）",
  "",
  "> 对应 4 张分页盲看编号图（每张 ≤ 30 格，无任何文字标签）：",
  "> - `evidence/gen/v10/contact-sheet-b-1.png`：编号 `001`–`028`（14 张手办底座 + 14 张实用小物）",
  "> - `evidence/gen/v10/contact-sheet-b-2.png`：编号 `029`–`056`（阶段 A 定稿 16 张 + 阶段 B 食物/节日 12 张）",
  "> - `evidence/gen/v10/contact-sheet-b-3.png`：编号 `057`–`084`（阶段 B 海洋/太空/交通/动物 28 张）",
  "> - `evidence/gen/v10/contact-sheet-b-4.png`：编号 `085`–`102`（阶段 B 乐器/运动/日常/玩具/植物/建筑/奇幻 18 张）",
  "",
  "| 编号 | 所在分页 | 图纸 ID | 名称 | 主题/类型 | 件数 | 步数 | 使用的新模具（≤4 件） | 目标识别自审 | 最可能被看成的另一个东西（风险排查） |",
  "|---|---|---|---|---|---:|---:|---|---|---|",
];

const PAGES = [
  { file: "contact-sheet-b-1.png", title: "阶段 B 盲看图 1/4（编号 001–028 · 仅编号）", start: 0, end: 28 },
  { file: "contact-sheet-b-2.png", title: "阶段 B 盲看图 2/4（编号 029–056 · 仅编号）", start: 28, end: 56 },
  { file: "contact-sheet-b-3.png", title: "阶段 B 盲看图 3/4（编号 057–084 · 仅编号）", start: 56, end: 84 },
  { file: "contact-sheet-b-4.png", title: "阶段 B 盲看图 4/4（编号 085–102 · 仅编号）", start: 84, end: 102 },
];

for (const [i, { candidate, stats }] of allF.entries()) {
  const num = String(i + 1).padStart(3, "0");
  const pageIdx = PAGES.findIndex(p => i >= p.start && i < p.end) + 1;
  const m = candidate.model;
  const newCounts = new Map<string, number>();
  for (const pl of m.steps.flat()) {
    if (V10_NEW_MOULDS.has(pl.part)) newCounts.set(pl.part, (newCounts.get(pl.part) ?? 0) + 1);
  }
  const newDesc = newCounts.size
    ? [...newCounts.entries()].map(([id, n]) => `\`${id}\`×${n}`).join("、")
    : "无（纯 41 类）";
  const rev = REVIEWS[m.id];
  const typeTag = candidate.category === "display"
    ? (candidate.tallBackdrop ? "桌面手办台(高背≥6cm)" : "桌面手办台")
    : candidate.category === "base"
      ? "斜撑冰箱贴手办台(待实测)"
      : candidate.category === "desk"
        ? (candidate.cavityCm ? `实用收纳(${candidate.cavityCm})` : "实用桌面小物")
        : m.theme;
  keyLines.push(`| ${num} | 第 ${pageIdx} 页 | \`${m.id}\` | ${m.name} | ${typeTag} | ${stats.pieces} | ${stats.steps} | ${newDesc} | ${rev.target} | ${rev.misread} |`);
}
fs.writeFileSync(path.join(outDir, "contact-sheet-b-key.md"), keyLines.join("\n") + "\n");

const server = await createServer({
  root,
  cacheDir: path.join(root, ".tmp/vite-v10-sheets-b"),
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
    // 2. Render 4 paginated unnamed blind contact sheets (<= 28 cells per sheet, 272x272px image >= 256px)
    for (const pg of PAGES) {
      const slice = allF.slice(pg.start, pg.end);
      const cols = 5;
      const rows = Math.ceil(slice.length / cols);
      const page = await browser.newPage({ viewport: { width: 1620, height: rows * 308 + 110 }, deviceScaleFactor: 1 });
      const cellsHtml = slice.map((r, idx) => {
        const num = String(pg.start + idx + 1).padStart(3, "0");
        const id = r.candidate.model.id;
        const b64 = fs.readFileSync(path.join(root, "web/public/library", id, id + ".png")).toString("base64");
        return `<div class="cell"><span class="badge">${num}</span><img src="data:image/png;base64,${b64}" /></div>`;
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
          <h1>${pg.title}</h1>
          <span>单格渲染 276 × 276 px · 完整答案与双栏自审见 contact-sheet-b-key.md</span>
        </header>
        <div class="grid">${cellsHtml}</div>
      </body></html>`);
      await page.waitForTimeout(180);
      await page.locator("body").screenshot({ path: path.join(outDir, pg.file) });
      await page.close();
    }

    // 3. Render updated true-scale side elevation for ALL 14 figure stands with 9.0 cm reference figure silhouette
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
      const backdropAboveDeckCm = Number((((maxH - deckTopLayers) * 0.32)).toFixed(1));
      const magnetHeightCm = c.category === "base" ? Number(((c.magnet.heightPlates * 0.32)).toFixed(1)) : 0;
      const magnetBottomCm = c.category === "base" ? Number(((c.magnet.layer * 0.32)).toFixed(1)) : 0;
      return {
        id: c.model.id,
        name: c.model.name,
        pieces: r.stats.pieces,
        steps: r.stats.steps,
        widthStuds: c.width,
        depthStuds: c.depth,
        fpWidthCm: fp.width,
        fpDepthCm: fp.depth,
        clearanceCm: c.figureClearanceCm ?? 10.5,
        tallBackdrop: Boolean(c.category === "display" && c.tallBackdrop),
        backdropAboveDeckCm,
        isFridge,
        deckTopLayers,
        magnetHeightCm,
        magnetBottomCm,
        model: c.model,
      };
    });

    const page2 = await browser.newPage({ viewport: { width: 1760, height: 1800 }, deviceScaleFactor: 1 });
    const baseUrl = server.resolvedUrls!.local[0];
    await page2.goto(baseUrl + "render/model-review.html");
    await page2.evaluate("window.__name = (f) => f");
    const sideHtml = await page2.evaluate(async (standsData) => {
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

    await page2.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { background: #f8fafc; font-family: "PingFang SC", -apple-system, sans-serif; padding: 20px; width: 1520px; color: #1e293b; }
      .top { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 12px; }
      .top h1 { font-size: 20px; font-weight: 700; }
      .top span { font-size: 12.5px; color: #475569; }
      .grid { display: grid; grid-template-columns: repeat(4, 360px); gap: 13px; }
      .card { background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 10px; display: flex; flex-direction: column; gap: 6px; }
      .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 6px; }
      .head h2 { font-size: 13.5px; font-weight: 700; }
      .head .sub { font-size: 11px; color: #475569; margin-top: 2px; }
      .pill { font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 5px; white-space: nowrap; }
      .pill.desk { background: #e6f4ea; color: #137333; }
      .pill.tall { background: #ede9fe; color: #6d28d9; }
      .pill.fridge { background: #fef3c7; color: #b45309; }
      .stage { position: relative; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 6px; overflow: hidden; }
      .stage img, .stage svg { position: absolute; top: 0; left: 0; display: block; }
    </style></head><body>
      <div class="top">
        <h1>阶段 B · 14 款大号手办底座 1:1 比例正侧视图（配 9.0 cm 盲盒手办轮廓）</h1>
        <span>10 款桌面底座（7 款高背景 ≥6.0 cm，占比 70%）+ 4 款斜撑冰箱贴底座（承重待实物验证） · 比例尺 1 cm = 24 px</span>
      </div>
      <div class="grid">${panels}</div>
    </body></html>`);
    await page2.waitForTimeout(200);
    await page2.locator("body").screenshot({ path: path.join(outDir, "figure-stands-scale.png") });
    await page2.close();
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}

console.log("Wrote 4 paginated blind sheets, contact-sheet-b-key.md, and 14-stand figure-stands-scale.png");
