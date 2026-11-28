# v10-U1 易用性清障与交互修复（UI agent 提示词）

> 来源：2026-11-28 UI 易用性严格审查。必须先于 v10-U2 执行；两份都改 `web/src/`，不能并行。

在 /Users/chengzeyuan/Developer/savebrick 工作。目标是做一轮严格的易用性清障：不把麻烦留给用户，修掉交互死角、认知冲突和样式破损。先读 PROGRESS.md 的 v7、v9-U、v9-U2，再读 web/src/App.tsx、web/src/state.ts、web/src/styles.css，以及 web/src/screens/ 下对应页面。

## 必须修复的 9 项问题（均已用 Playwright 在 390×844、375×667、1280×800 复现）

### 1. 支持手机返回手势与浏览器返回键，保留列表状态
- 现状：App.tsx 和 state.ts 只改内存 screen，不更新 history；在手机上左滑/侧滑返回会直接退出整个网页。Target.tsx 切到「中 · 小物盒」并滚到 300px 后进入拍照再返回，分组会重置为第一项、滚动位置清零（App.tsx:36）。
- 做法：
  - 接入 history.pushState / popstate：进入子页入栈，点返回或触发系统返回手势正确退回上一屏；顶层底栏切换用 replaceState；打开 Sheet 时按返回键先关弹层再退页。刷新与深链不破坏现有 ?mock= 查询参数。
  - 保留 Target 的分类、分组筛选和滚动位置（至少在从子页返回时恢复，不强行 scrollTo(0, 0)）。

### 2. 首次拍照不再先拦路，减少一次点击，修掉取消识别跳错页
- 现状：PhotoGuide.tsx:92 一进页面就自动弹出隐私确认框，挡住引导图和示例照片；点击「同意并继续」时 nextPicker.current 为 null，弹窗关闭后什么也不发生，用户还得再点一次「拍照」。在首页点示例图后，识别中点 × 取消，state.ts:121-124 强跳 photo-guide 并触发隐私弹窗。
- 做法：
  - 仅在用户点击「拍照」或「从相册选」且尚未同意时弹出隐私确认；点「同意并继续」后直接拉起刚才点的相机或相册。示例照片和「用上次的零件」不被拦截。
  - state.ts 记录发起识别的来源页（home / photo-guide / inventory / build），取消识别时退回来源页。

### 3. 修掉分步搭建横滑零件条误触翻页，小屏一屏放齐，整卡可点
- 现状：Build.tsx:86-95 的左右滑动翻页只排除了 .viewer, button, [role=dialog]，漏了 .kit-parts-scroll；实测横滑零件条直接从第 1 步跳到第 2 步。卡片只有「在哪？」按钮可点。375×667 上 .kit-build-window 的 min-height: 50dvh（build-views.css:58）导致总高 700px，「下一步」掉出首屏（bottom 685px）。
- 做法：
  - 手势翻页排除 .kit-parts-scroll 及任意可横向滚动容器。
  - 整张零件卡可点击触发找件。
  - .kit-build-window 改为 flex: 1 1 0; min-height: 220px，375×667 和 390×844 下搭建页严格贴合 100dvh、不竖向滚屏。
  - 3D 视口角落加「重置视角」按钮（48px 触控区）；桌面/外接键盘支持左右方向键切步。

### 4. 理顺首页入口与“随便看看”结果页
- 现状：Home.tsx:57「拍一堆积木」和 Home.tsx:65「随便看看」行为相同（target: undefined）；无目标结果页顶部已有推荐图纸，底部又有「看看能拼什么」跳去几乎一样的 Plans 页；下方 DetectionReview 仍是旧样式，一次堆出几百个待确认卡片。
- 做法：
  - 已有库存时，「用上次的零件」和选目标页的卡片标出「能拼！ / 差 N 块」或优先展示能拼的图纸。
  - 无目标拍照后给出一屏干净的推荐（马上能拼 / 再找几块 / 其他图纸），提供「查看/整理零件（N 块）」入口；去掉推荐页套娃，不在推荐页下倾倒几百个旧样式卡片（保留路由兼容）。

### 5. 消除结果页“双黄按钮”错觉，优化确认弹层
- 现状：Results.tsx:79-83 的 StatusBadge（先核对 14 块）与下方 BrickButton（先确认）同为黄底黑边放大镜药丸、紧贴堆叠。TargetReview.tsx 的「这 4 块都对」不吸底，375×667 上落在 834px；零件名单字折行（薄/板）；剔除 1 块要进二级页。
- 做法：
  - 待确认状态只保留一个黄色主按钮；状态改为无边框文字提示。
  - TargetReview 主操作栏固定在弹层底部；缩略图右上角加「× 跳过这块」（记为 noCandidate，不入库）；修正名称折行。
  - 严守 v9-U2：不放宽批量门槛（原第一猜一致且 ≥ 0.05），保持 0 错误模具入库。

### 6. 修详情页图文配色矛盾、假开关和内部标签占屏
- 现状：Detail.tsx:50, 78-93 中 3D 默认图纸原色，清单却是用户混色库存；gap > 0 时点「用我的颜色看看」模型不变但按钮文字翻转；一整张大卡只放「待实物试拼」。
- 做法：
  - 点「用我的颜色看看」直接按 match.assignment 渲染真实配色预览，并轻提示「其中 N 处用了库存里的其他颜色」；不再有点了无变化的假开关。
  - 去掉只放「待实物试拼」的独立大卡（需要时收成底部一行小字）。

### 7. 修“我的零件”：辨认要能看照片、总数别虚高、误删可撤销
- 现状：Inventory.tsx:61 打开的 EditSheet（InventorySheets.tsx）没有照片裁剪图；选完形状或颜色立刻关闭；Inventory.tsx:38 把碎片噪点算成「共 629 块」，与首页「28 块」冲突；− 减到 0 直接消失无撤销；顶层 Tab 页还带返回键；吸底操作条叠在 BottomNav 上共占 151px。
- 做法：
  - EditSheet 打开单个识别框时，顶部显示放大的照片裁剪高亮图（复用 Photo + cropAround）；形状和颜色可都改完，点「保存」统一生效（保留删除）。
  - 顶部主数字改为「可用 X 块」，与首页一致；待确认/未辨认只在 Tab 徽章显示。
  - 减到 0 或删除后弹出 4 秒带「撤销」的轻提示。
  - 去掉 Inventory 左上角返回键；「手动添加 / 补拍」移到页内或顶部，不再双层吸底。

### 8. 选目标减少重复弹窗，完成页“再拼一个”可返回
- Target.tsx:64：当前分组内该系列只有 1 个变体时，点卡片直接选中，不再弹尺寸选择。
- Done.tsx:63-67：展开扣件选择后提供「返回」，可回到原操作区。

### 9. 修掉全部实测样式与布局破损
- styles.css:41 补 .brick-button.wide { width: 100%; }，修复「查看我的零件」「删除」「先选一个形状」半宽左对齐。
- AddSheet 的 .sheet-confirm 背景与白色弹层统一，形状/颜色/数量更紧凑。
- 修复桌面端（1280×800）和有历史记录的手机端首页底部被 BottomNav 压住。
- Plans 中自适应款（小房子框、楼梯等）滚入视口后稳定显示缩略图，不长期停在灰色占位。

## 验收与约束
- 文件归属：仅改 web/src/、e2e/、evidence/ui/v10-u1/。不改 core/、models/、web/public/library/、api/、eval/、scripts/、weights/。
- 识别 agent 占用 GPU/CPU：不跑 real.spec.ts，不调用真实识别。不停 5273 / 8273，自测用独立端口。
- 修改受影响的 e2e（measure-entry.mjs、mock.spec.ts、mobile-gallery.mjs、target-review-effort.mjs 等）时不得放宽安全或正确性断言（v9-U2 的 0 错误入库、无水平溢出、48px 触控区），并在汇报中列出改了哪些 e2e 及原因。
- 用 Playwright 在 390×844、375×667、1280×800 实测并断言全部修复（横滑 .kit-parts-scroll 不翻页、history.back() 正确退页、EditSheet 显示照片裁剪、375×667 搭建页不滚屏且确认弹层主按钮可见、.brick-button.wide 满宽、撤销生效），截图存 evidence/ui/v10-u1/ 并逐张核看。
- 全部通过：source env.sh && make test、前端单测、mock 手机/桌面 e2e、根与前端 npx tsc --noEmit、pnpm build:web、字号与对比度检查；冷首屏 JS gzip ≤ 120 kB。不提交 git。
- 重新读完 PROGRESS.md 后在末尾追加「PROGRESS v10-U1 — 易用性清障与交互修复」，逐项写前后实测数据与截图路径。
