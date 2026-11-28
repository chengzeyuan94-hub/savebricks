# v10-U3 易用性清障（在 v10-U2 之上执行，取代 ui-v10-u1-usability.md）

> 来源：2026-11-28 对 v10-U2 的复审。v10-U1 从未执行；本提示词把仍未修的 v10-U1 问题和 v10-U2 的遗留合并成一轮。

在 /Users/chengzeyuan/Developer/savebrick 工作。先读 PROGRESS.md 的 v9-U2、v10-U2，再读 web/src/App.tsx、web/src/state.ts、web/src/Sheet.tsx、web/src/dialog-motion.ts、web/src/route-motion.css、web/src/three/Viewer3D.tsx 和下文提到的页面。

v10-U2 的动效和省电成果必须保留：详情静止 0 帧、FocusPhoto 每次手势 ≤ 2 次提交、Sheet 进出场和下拉关闭、背景锁滚、切页方向动效、关键帧不动画布局属性、减弱动效下立即完成。改动后重跑 v10-U2 的五个测量脚本，数字不得退步。

## 复审实测（2026-11-28 16:40，5273 开发服务，?mock=1，Chrome）

| 检查 | 390×844 | 375×667 |
| --- | --- | --- |
| 从首页到结果页，history.length 增加 | 0 | 0 |
| 搭建页按系统返回 | 退出网页，到 about:blank | 同左 |
| 在零件条上横滑 | 第 1 步跳到第 2 步 | 同左 |
| 搭建页静止 1 秒，WebGL clear 次数 | 60 | 60 |
| 搭建页总高 / 「下一步」底边 | 844 / 829，刚好放下 | 700 / 685，超出 667 |
| Sheet 打开锁滚、下拉 140px 关闭、关闭后解锁 | 通过 | 通过 |
| 页面报错 | 0 | 0 |

代码核对确认仍未修：PhotoGuide.tsx:99 `useState(!consented)`；state.ts:135 取消识别固定回 photo-guide；styles.css:34 只有 `.btn.wide`；Build.tsx:91 手势排除列表没有 `.kit-parts-scroll`；Results.tsx:128-131 状态徽章和「先确认」仍是两个黄色药丸；Detail.tsx:79-81 配色开关和 Detail.tsx:84-91 的「待实物试拼」卡；Inventory.tsx:33 顶层 Tab 仍有返回键；InventorySheets.tsx:87 选完立刻关闭、没有照片；Done.tsx:59-66 展开后无返回。

## 要做的事

### 1. 返回手势与 history（最高优先级）
- 接入 history.pushState / popstate：进入子页入栈，系统返回和浏览器返回退回上一屏，并沿用 route-motion 的 "back" 方向动效。底栏 Tab 切换用 replaceState。首页再按返回才离开网页。
- 有 Sheet 或隐私弹窗打开时，返回键先通过 useDialogMotion 的 exit 关闭弹层，再退页。
- 刷新和深链保留 ?mock= 参数，刷新后 history 不出现失效条目。
- 返回 Target 时恢复分类、分组和滚动位置；RoutedPage 只在前进时 scrollTo(0, 0)。

### 2. 搭建页
- 搭建页静止省电：当前高亮呼吸让 Viewer 一直以 60 帧渲染。改为只在步骤切换、用户交互或找件关闭后呼吸约 2.5 秒，然后停在静态高亮并停止绘制。搭建页静止 1 秒内 clear 和 draw 都要是 0。
- Build.tsx:91 的翻页手势排除 `.kit-parts-scroll` 和任何可横向滚动的祖先。用一步零件多到需要横滚的图纸测试，确认横滑零件条只滚动列表，不翻页。
- 整张零件卡可以点，点后打开找件，不再只靠「在哪？」。
- 375×667 下搭建页高度等于视口、不出现竖向滚动，「上一步 / 下一步」完整可见。可以把 `.kit-build-window` 改成 `flex: 1 1 0; min-height: 220px`。
- 3D 视口角落加「回正视角」按钮，触控区至少 48px。键盘左右方向键切步。

### 3. 拍照入口与取消识别
- 只在用户点「拍照」或「从相册选」且还没同意时弹隐私确认。点「同意并继续」后，在同一次手势里打开刚才点的相机或相册。示例照片和「用上次的零件」不弹窗。
- state.ts 记录识别从哪里发起（home / photo-guide / inventory / build），取消识别时回到那一页。

### 4. 结果页与推荐
- 待确认时只保留一个黄色主按钮；状态改成无边框的文字提示，不再是第二个黄色药丸。
- TargetReview 的主操作栏固定在弹层底部，375×667 下不滚动也能看到「这 N 块都对」。每张缩略图右上角加「× 不是这块」，效果同「都不是」（记为 noCandidate，不入库）。修掉「薄 / 板」单字折行。
- 严守 v9-U2：批量门槛不变（原第一猜一致且 ≥ 0.05），照实回答后错误模具入库为 0。
- 无目标结果页不要再套一层几乎一样的 Plans 页，也不要在推荐下面堆几百个旧样式待确认卡；保留「整理零件（N 块）」入口和路由兼容。
- 已有库存时，「用上次的零件」进入的选目标页给卡片标上「能拼！ / 差 N 块」，或把能拼的排在前面。

### 5. 详情页
- 点「用我的颜色看看」时，直接按 match.assignment 渲染用户的真实配色；有颜色替换时用一行轻提示说明。不能再出现按钮文字变了、模型却没变的情况。
- 去掉只为「待实物试拼」而存在的整张卡片；有尺寸、玩偶、内腔信息时照常显示，「待实物试拼」最多收成一行小字。

### 6. 我的零件
- EditSheet 打开单个识别框时，顶部显示这块零件的放大照片裁剪（复用 Photo 和 cropAround）。形状和颜色都能改，点「保存」一起生效；保留删除，删除后接现有的撤销提示。
- 顶部主数字改为「可用 X 块」，和首页一致；待确认和未辨认的数量只出现在 Tab 徽章上。
- 去掉 Inventory.tsx:33 的返回键，和「我的作品」保持一致。「手动添加 / 补拍」放进页内，不再和底栏叠成两层吸底。

### 7. 选目标与完成页
- 当前分组里这个系列只有一个款式时，点卡片直接选中，不再弹尺寸选择。
- 完成页点「再拼一个」后，提供「返回」回到原来的操作。

### 8. 样式破损
- 补 `.brick-button.wide { width: 100%; }`，检查所有 `className="wide"` 的 BrickButton 都占满宽。
- AddSheet 的 `.sheet-confirm` 背景和白色弹层一致。
- 1280×800 桌面和有历史库存的手机首页，底部内容不被底栏遮住。
- Plans 里的自适应款（小房子框、楼梯等）滚入视口后显示缩略图，不长时间停在灰色占位。

## 验收与约束
- 只改 web/src/、e2e/、evidence/ui/v10-u3/。不改 core/、models/、web/public/library/、api/、eval/、scripts/、weights/。
- 识别 agent 正在用 CPU 和 GPU：不跑 real.spec.ts，不调用真实识别。不停 5273 / 8273，自己测试用独立端口。
- 用 Playwright 在 390×844、375×667、1280×800 实测，并断言：history.back() 逐级退页并先关弹层；横滑零件条不翻页；搭建页和详情页静止 1 秒 0 帧；375×667 搭建页不滚动、确认弹层主按钮可见；`.wide` 按钮满宽；同意后直接打开选择器；取消识别回到来源页；EditSheet 显示照片裁剪；撤销能恢复。
- 主要用户用 iPhone：手机流程再用 Playwright WebKit 跑一遍（本机已装 webkit），重点看返回、Sheet 进出场和下拉关闭、隐私弹窗和找件双指缩放。
- 修改 e2e 时不得放宽 v9-U2 的 0 错误入库、无水平溢出和 48px 触控区断言；汇报中列出改了哪些 e2e 和原因。
- 截图存 evidence/ui/v10-u3/，逐张检查。
- 全部通过：`source env.sh && make test`、前端单测、手机和桌面 mock e2e、根目录与 web 的 `npx tsc --noEmit`、`pnpm build:web`、字号与对比度检查；冷首屏 JS gzip ≤ 120 kB。不提交 Git。
- 重新读完 PROGRESS.md 后，在末尾追加「PROGRESS v10-U3 — 易用性清障」，逐项写前后实测数据和截图路径。
