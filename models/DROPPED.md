# Dropped fixed models (M2 review)

Every design was rendered with `render/shoot-model-review.ts` (front-left and back-right 3/4
views, designer colours) and looked at. A model was kept only if a child would recognise the
subject without being told; otherwise it was redesigned (up to twice) or dropped. Dropped ids are
listed in `models/src/dropped.ts`, so `models/src/build.ts` never writes them. The last rejected
render of each is kept as `evidence/models/dropped-<id>.png`.

| id | name | versions tried | reason |
|---|---|---|---|
| crab | 螃蟹 | 2 | Slope claws and a cheese-slope V never looked like pincers. It read as a red bench or slab with eye stalks. |
| lantern | 灯笼 | 2 | It read as a red box or diamond with yellow caps. Studs-up 2×2 parts give no round body and no tassel. |
| panda | 熊猫 | 2 | The black and white bands read as a striped box or a robot. A 4-wide studs-up head has no room for eye patches. |
| cat | 小猫 | 3 | Side view with cone ears looked like a horned goat. Sitting front view looked like a box or castle tower with turrets. |
| fish | 小鱼 | 5 | Tried a diagonal slab, a flat mosaic, upright on the table, on a stand, and on two posts. At 2 studs thick the 2×2 slopes give a chunky orange block, and a forked tail would need pieces held only from above. Dropped in review round 2. |

Redesigned and kept after review (first version rejected): bird (V-shaped back looked like a
shoe), fish (two versions rejected: diagonal slab, flat mosaic), heart (two versions rejected:
flat-topped upright wedge, flat pixel heart), watermelon (looked like a red roof, now a
half-moon slice), rabbit (box with a U), penguin (black box), dog (ear plate looked like a hat),
snowman (blocky, now has stick arms and a top hat), tent (plain roof, now has a door),
christmas-tree, balloon, plane, cake, burger, bridge (made larger and clearer).

Review round 2 (lead review of the contact sheets) asked for bird, christmas-tree, dining-set,
dog, fish, snail and rabbit to be redesigned. Results:
- bird: tall head with a yellow beak, eyes, wings sticking out, raised tail, orange legs on a branch. Kept.
- christmas-tree: tall cone with a visible brown trunk, a 6×6 tier, a 4×4 tier and a 2×2 top, round ornaments and a yellow star. Kept.
- dining-set: a table with legs, a plate and fruit, and two chairs with legs, seat and backrest on a wooden floor. Kept.
- dog: four legs, red collar, neck, head with a snout, black nose, brown ears, tail with a white tip. Kept.
- snail: long body, tall eye stalks, tall round two-colour shell. Kept.
- rabbit: big feet, body with rounded sides, round tail, eyes and pink nose, tall ears. Kept.
- fish: dropped after two more versions (see above).

New larger models added in round 2: castle-gate 城堡大门 (40), sailboat-big 大帆船 (24),
tree-house 树屋 (39), t-rex 霸王龙 (27).

Totals: 5 dropped of 61 designs; 56 kept.

---

# v10-G Phase A 审图记录与 DROPPED 复盘

## 历史 5 个放弃造型的复盘（用新模具重新尝试）

| 原 id | 新 id | 名称 | 结果 | 说明 |
|---|---|---|---|---|
| crab | `v10-crab` | 红钳小螃蟹 | **已挽救收录** | 用 `49668` 水平尖牙板 + 斜坡上颌做出张开的立体双钳，用 `98138p07` 印刷眼睛圆片装在白色眼柄顶上，加 4 条橘色侧腿，一眼辨识为螃蟹。 |
| lantern | `v10-lantern` | 中秋红灯笼 | **已挽救收录** | 首版带厚木架被读成柜中圆柱；二版改为 9 件独立饱满红灯笼（底部反斜坡收腰 + 黄色腰带 + 顶部 `30367` 2×2 红色半球盖），圆润灯笼轮廓清晰可读。 |
| panda | `v10-panda` | 坐姿小熊猫 | **已挽救收录** | 用黑色 `3005pe1` 正面印刷眼睛砖直接形成带白眼珠的黑眼圈，配 `49307` 黑色圆弧顶耳朵、黑色双臂与坐姿脚掌，彻底摆脱条纹盒子观感。 |
| cat | `v10-cat` | 橘色小奶猫 | **已挽救收录** | 用橘色 `3005pe1` 正面印刷眼睛砖配白口鼻、粉鼻尖、三角形斜坡猫耳与高翘白尖尾巴（`49307`），正面坐姿清晰可读。 |
| fish | `v10-fish` | 珊瑚小丑鱼 | **已挽救收录** | 1 凸点薄身立于蓝色海浪底座，用 `3005pe1` 眼睛砖、`93273` 1×4 双弧形流线鱼背，以及两片夹层 `49668` 尖牙板做出真实的上下分叉鱼尾（11 件）。 |

## v10-G Phase A 新放弃造型

| id | name | versions tried | reason |
|---|---|---|---|
| v10-toaster | 复古吐司机 | 2 | 凸点朝上缺少侧面细槽与薄吐司片，首版和二版（加早餐盘）在盲看审图时都容易被读成带棕块的小台面，未达一眼辨识标准，改为放弃并替换为 `v10-retro-tv`（复古小电视）。 |

---

# v10-G Phase B 审图、返工与替换记录

## 阶段 A 样张返工（6 款）

| id | 名称 | 返工次数 | 调整内容与审图结果 |
|---|---|---:|---|
| `v10-jellyfish` | 发光小水母 | 1 | 将旧版紧贴伞底的实心底座改为 4 条清晰分离的粉白细长垂坠触手悬在蓝色水面上方，彻底去除“粉色蘑菇/冰淇淋”观感。 |
| `v10-retro-tv` | 复古小电视 | 2 | 将屏幕改为居中 4 凸点宽大青蓝屏，顶部改为细长尖锥兔耳天线与散热格栅，去除“工厂双烟囱”误读。 |
| `v10-saturn` | 光环土星 | 2 | 改为饱满 4×4 橙色圆球体配连续闭合、仅 1 层薄板厚的浅棕金星环，彻底消除“螺旋桨/无人机”误读。 |
| `v10-lantern` | 中秋红灯笼 | 1 | 增加底部细长金色流苏垂柱、上下收口金环与顶部 `3659` 拱形黑色提手，不再被读成花瓶或消防栓。 |
| `v10-cat` | 橘色小奶猫 | 1 | 增高竖立尖三角耳，在口鼻两侧加入白色 `49668` 尖牙胡须，猫脸辨识更清晰。 |
| `v10-bday-crown` | 生日小皇冠 | 1 | 改为中空细圈环底配 4 尖塔间向下弧形凹口与低位红蓝宝石，去除厚城堡观感。 |

## 阶段 B 盲看自审与零撞题替换记录

为保证 102 个新系列与现有 181 张图纸零题材撞车、且每款通过「目标识别 vs 最可能被看成的另一个东西」双栏盲看审图，以下初稿被放弃或返工替换：

| 放弃/替换初稿 | 原因 | 替代或返工定稿 |
|---|---|---|
| `figstand-desk-terrace-m` | 与花园高拱台外形过于接近 | 替换为 `figstand-desk-cloud-m`（蓝白阶梯云朵手办台） |
| `v10-ice-cream-cone` / `v10-watermelon-slice` / `v10-donut` / `v10-boba-tea` | 与现有冰淇淋/西瓜/甜甜圈题材重合或首版细柱观感偏像灯塔 | 替换为零撞题食物：`v10-popsicle`（彩虹小冰棒）、`v10-hotdog`（芥末小热狗）、`v10-ramen`（拉面小碗）、`v10-fries`（脆皮薯条盒） |
| `v10-xmas-tree` / `v10-snowman` / `v10-bday-cake` | 与现有圣诞树/雪人/生日蛋糕题材重合 | 替换为零撞题节日造型：`v10-santa-sleigh`（圣诞雪橇）、`v10-xmas-wreath`（圣诞花环）、`v10-bday-cupcake`（奶油纸杯蛋糕） |
| `v10-lighthouse` / `v10-helicopter` / `v10-shiba` / `v10-penguin` / `v10-mini-robot` / `v10-rubber-duck` / `v10-cactus-pot` | 与现有灯塔/直升机/小狗/企鹅/机器人/小黄鸭/仙人掌题材重合 | 替换为零撞题全新系列：`v10-octopus`（八爪小章鱼）、`v10-excavator`（黄色挖掘机）、`v10-fox`（森林小红狐）、`v10-owl`（猫头鹰站枝）、`v10-spinning-top`（彩虹小陀螺）、`v10-rocking-horse`（摇摇小木马）、`v10-bonsai`（樱花小盆景） |
| `v10-ghost` / `v10-chick` / `v10-alien-bot` / `v10-ladybug` / `v10-coffee-cup` / `v10-onigiri` / `v10-owl` / `v10-xmas-wreath` | 首版盲看发现连眼护目镜、头顶眼、把手偏隐蔽或顶角偏尖等瑕疵 | 全部完成 1 轮返工（拉宽双眼间距、改用正面 `3005pe1` 眼睛砖、外露左侧 C 形咖啡杯把、绿竹叶垫底、花环圆角居中红蝴蝶结），复审通过 |

---

# v10-G Phase C 返工、严审与精简记录

产品负责人对阶段 B 102 张样张执行盲看复核后，指出 19 款“没认出来”造型需重做（每款最多再试 2 版，仍不像则果断放弃）、10 款“勉强认出”需小修、4 款冰箱贴底座需拉出显著轮廓差异，并要求执行严格自审标准（只凭渲染图几何特征判断，若“最可能被看成的另一个东西”是常见物体且拿不出图上至少 2 处对方不具备的可见特征，一律判失败）。

## 阶段 C 放弃的 11 款造型（均已从库与发布索引移除）

| 原编号 | id | 名称 | 累计尝试版数 | 放弃原因（按渲染图严格自审） |
|---|---|---|---:|---|
| 034 | `v10-jellyfish` | 发光小水母 | 3 | 63 类凸点朝上零件缺乏细软垂丝与透明件：四角细柱版被看成粉色凉亭，中轴单柱版被看成粉色蘑菇/太阳伞，图上无法同时给出水母独有的半透明伞膜与多条飘逸触手，果断放弃。 |
| 046 | `v10-onigiri` | 海苔饭团 | 2 | 正交斜坡堆叠出的白色三角形配底端黑块，无论垫绿板还是棕板都容易被看成冰屋、雪顶小屋或门洞三角屋顶，拿不出 2 处冰屋不具备的可见造型特征，果断放弃。 |
| 052 | `v10-mooncake` | 中秋月饼 | 2 | 4×4 小体量平面饼块即便加 25269 圆角花边和切角蛋黄，在三维小图下仍容易被读成普通点心盒、派或方块小蛋糕，辨识度不足，果断放弃。 |
| 060 | `v10-anchor` | 铁艺船锚 | 2 | 深灰竖杆配上下横梁和顶拱，在正交积木网格下缺少平滑圆弧锚爪，容易被看成铁艺门架、字母 T 或哑铃架，果断放弃。 |
| 064 | `v10-crescent-moon` | 弯月与星 | 2 | 竖立黄色 C 形折角件缺少纤细弯弧尖角，极易被看成黄色字母 C、吊钩或夹具，果断放弃。 |
| 080 | `v10-drum-kit` | 红色架子鼓 | 2 | 15–20 件小尺寸下底鼓与桶鼓都是紧挨的红白方块/小圆柱，缺少倾斜鼓面与长细金属镲架，容易被看成工业仪表台或小型红白机器，果断放弃。 |
| 081 | `v10-trumpet` | 金色小号 | 2 | 水平黄色直条配前端斜坡缺少中空圆形喇叭口与弯曲回流铜管，容易被看成订书机、黄色工具或玩具小火车，果断放弃。 |
| 082 | `v10-gramophone` | 复古留声机 | 2 | 凸点朝上无法把大号角斜向前方张开，改为朝上喇叭口后反而像路灯、高脚杯或奖杯底座，果断放弃。 |
| 088 | `v10-coffee-cup` | 热气咖啡杯 | 3 | 红杯版被看成红椅子；改天蓝圆柱杯+外露侧把后，顶面凸点与侧环仍像蓝色消防栓或迷你水泵，且缺少清晰中空杯口，果断放弃。 |
| 090 | `v10-gameboy`（曾改名 `v10-handheld-console`） | 掌上游戏机 | 2 | 竖版被看成灰白冰箱；改宽屏横版并去掉品牌 ID 后，正面缺少细微十字键和凸点按键层次，仍容易被看成条形音箱或小收音机，果断放弃。 |
| 094 | `v10-hourglass` | 金色沙漏 | 2 | 63 类无透明圆锥玻璃件，双黄立柱夹着不透明沙色块与青色中段，极易被看成小木凳、迷你凉亭或光学显微镜，果断放弃。 |

## 阶段 C 重做保留的 8 款原“没认出来”造型

| 原编号 | id | 名称 | 返工要点（前后对比见 `evidence/gen/v10/phase-c-before-after-*.png`） |
|---|---|---|---|
| 047 | `v10-hotdog` | 芥末小热狗 | 去掉多余白盘，拉长为 8 凸点双面圆弧面包夹心，暗红香肠两端探出并圆角收头，顶部铺交错亮黄芥末条。 |
| 048 | `v10-ramen` | 拉面小碗 | 改为底部窄圈足 + 四面反斜坡外扩敞口红边黑碗，碗内铺黄面汤、白蛋黄、粉鱼板与葱花，碗口横架两根平行的米色长筷。 |
| 071 | `v10-scooter` | 城市踏板车（去品牌化） | 去除复古浅蓝配色，改红白现代踏板造型，拉大前后轮距，留出清晰的低跨步踏板空档、红挡泥板、黑鞍座与三凸点宽车把黄头灯。 |
| 089 | `v10-alarm-clock` | 双铃小闹钟 | 用圆弧顶角取代烤面包机方盒轮廓，白表盘中央加入醒目黑色指针，顶部架高两枚 30367 金色半球大铃铛与中央黑敲槌。 |
| 091 | `v10-spinning-top` | 彩虹小陀螺 | 底部由窄尖支点经反斜坡急速外扩至 4×4 红蓝双层飞轮，上半部四面斜坡向心收拢并立出纤细红白捻柄，呈现标准菱形陀螺轮廓。 |
| 092 | `v10-rocking-horse` | 摇摇小木马 | 加长底部棕色弧形摇木至 8 凸点且两端上翘，拉宽前后马腿空档，配鲜红马鞍、深棕鬃毛、前探斜坡马吻、竖耳与后甩马尾。 |
| 093 | `v10-teddy-bear` | 泰迪小熊 | 加宽至 4 凸点圆润熊身与淡棕肚皮，双 `3005pe1` 正面印刷眼分置两侧并留出淡棕鼻梁间距，配前探黑鼻头、红领结、双圆耳与前伸脚掌。 |
| 100 | `v10-treasure-chest` | 海盗藏宝箱 | 扩容为 6×4 深棕木箱，箱前加黑铁箍与中央金色锁扣，后侧掀起高拱弧形木盖，敞口箱膛内堆满金币与红蓝宝石。 |

## 阶段 C 其他专项修改（10 小修 + 4 冰箱贴底座 + 3 去品牌/改名）

- **冰箱贴手办底座 `011`–`014`**：保留 `011` 基础蓝灰悬挑平台；在严守 ≤30 件与全部结构/磁铁面检查的前提下，精简底座悬挑件并将省下的结构预算用于上层轮廓：`012` 增高带 `3659` 拱窗的白色拱门背墙、`013` 改出前侧双柱加高镂空阳台护栏与角落花朵、`014` 改出左右高耸机甲斜翼护板。
- **商标与去品牌化**：`v10-camera` 更名为「复古相机」并改用黑银旁轴复古外观（去除彩色条纹）；`v10-fries` 改用白底天蓝条纹小食纸盒（去除红黄品牌联觉）；`v10-alien-bot` 改为橙白宇航服配天蓝外星头与双黄天线（去除绿头蓝衣特定角色联觉）；`v10-scooter` 改名「城市踏板车」并去复古品牌化；`v10-gameboy` 曾改 ID 并重做，因仍未过严审最终放弃。
- **10 款小修项**：`v10-lantern`（补金色腰带与均衡红腹弧度）、`v10-retro-tv`（3 凸点深木箱配正显宽大青屏+白红旋钮+兔耳天线）、`v10-bday-crown`（增高加厚实体金圈配 6 枚高耸金尖顶与红蓝顶珠）、`v10-starfish`（6×6 浅蓝海面衬托五条分离明显的橘色长腕与黄色凸点）、`v10-lunar-rover`（加长双联四轮车架、双镜头高位桅杆与大白抛物面天线）、`v10-fire-truck`（拉长 8 凸点三轴车身配 `2412` 格栅白色云梯）、`v10-biplane`（拉宽 8 凸点上下双翼并加高双翼支柱留出通透翼间空隙）、`v10-excavator`（抬高鹅颈式黄色大臂高过驾驶室并前伸暗灰挖斗）、`v10-camera`（黑银旁轴机顶取景窗+前探青蓝玻璃镜头筒+红快门）、`v10-windmill`（白塔红锥顶前方正挂等长对称四叶十字木风车翼配红轴心）。

阶段 C 最终保留系列 F 共 **91** 款（14 手办底座 + 14 实用小物 + 63 创意小造型；全库合计 **272** 张图纸：181 原库 + 91 系列 F）。



