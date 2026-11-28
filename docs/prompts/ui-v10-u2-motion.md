# v10-U2 丝滑动效与渲染省电（UI agent 提示词）

> 来源：2026-11-28 UI 易用性严格审查。在 v10-U1 验收通过后执行。

在 /Users/chengzeyuan/Developer/savebrick 工作。在 v10-U1 的基础上，专攻丝滑动效、触控质感与渲染省电，让应用在手机上顺滑跟手、不发烫。先读 PROGRESS.md 的 v10-U1、web/src/App.tsx、web/src/ui.tsx、web/src/styles.css、web/src/design/bricks.css、web/src/three/Viewer3D.tsx、web/src/screens/Build.tsx。

## 要做的 5 件事

### 1. 消除三处渲染性能瓶颈
- **Viewer3D 按需渲染（Viewer3D.tsx:73-95）**：现状详情页静止时 WebGL 仍每秒 clear/render 60 次。只在 OrbitControls 交互或阻尼未停稳、掉落动画 s.anim、自动转向 s.turn、autoRotate、高亮呼吸（highlight 非空）时调度 rAF。详情页静止 1 秒内渲染次数须为 0。
- **FocusPhoto 脱离 React 每帧重渲染（Build.tsx:170-232）**：380ms 拉近与每次 pointermove 都 setCamera(box)。改为通过 ref 直接更新 SVG viewBox，动画结束或抬手时再同步一次状态，双指缩放和平移跟手。
- **消灭布局属性动画**：entry-views.css:117（扫描光束）、build-views.css:133（彩纸）、styles.css:81（扫描线）对 top 的关键帧全部改为 transform: translate3d(...)；核对无引用后清理 styles.css 中的旧原型死样式。

### 2. Sheet 与隐私弹窗：进出场 + 背景锁滚 + 下拉关闭
- 现状：Sheet 只有僵硬的 40px 入场，关闭瞬间消失，不能下拉关闭，打开时 body 仍可穿透滚动；PhotoGuide 的 dialog 无动效。
- 做法：
  - Sheet 顶部加抓手条，拖动头部下滑跟手，超过约 90px 或快速下甩则滑出关闭，否则回弹。
  - 遮罩淡入淡出 180–220ms；面板上滑入 260ms（cubic-bezier(0.2, 0.85, 0.25, 1)），下滑退场 200ms，退场结束后卸载。隐私弹窗用一致的轻缩放/上浮进出场。
  - 打开时锁定底层滚动，.sheet-body 加 overscroll-behavior: contain。

### 3. 页面切换过渡，消除“正在打开…”闪屏
- 按导航方向做克制的进场：前进轻右滑+淡入 180–220ms，返回轻左滑+淡入，底栏 Tab 轻淡入 150ms，不阻塞点击。
- 首页空闲时（requestIdleCallback，兜底 setTimeout）预加载 Target、Results、Plans、Inventory、Assembly；切屏用 startTransition 保留上一屏。冷首屏 JS gzip 仍 ≤ 120 kB。

### 4. 统一触控微动效与搭建页节奏
- 给首页卡片、目标卡片、图标按钮、推荐卡片、作品卡片、搭建页返回键、筛选胶囊、零件库 +/-、候选卡加按压过渡（90–140ms ease-out）；底栏 Tab 高亮平滑切换。
- 切步时保留 3D 掉落；步数和进度格点亮带轻弹，新一步零件卡 120–180ms 淡入；「拼好啦！」标题、勋章、操作区错峰进场（总时长 ≤ 450ms）。
- 撤销提示、缺件列表展开收起加平滑过渡。

### 5. 减弱动效
- 在 prefers-reduced-motion: reduce 下，所有新增过渡、弹层滑动、弹跳、彩纸、扫描动画退化为无位移或瞬时完成；Sheet 关闭不得因等待退场动画而卡住。

## 验收与约束
- 文件归属：仅改 web/src/、e2e/、evidence/ui/v10-u2/。不改 core/、models/、web/public/library/、api/、eval/、scripts/、weights/。
- 不占 GPU、不跑 real.spec.ts、不停 5273 / 8273，自测用独立端口。
- Playwright 实测并写入 PROGRESS：
  1. 详情页静止 1 秒 WebGL 渲染次数从 60 降到 0；拖动时正常渲染，松手停稳后回到 0。
  2. FocusPhoto 拉近期间 React 重渲染次数前后对比。
  3. 关键 CSS 动画不再动画 top/left/width/height。
  4. Sheet 打开时背景不穿透；下拉关闭与点击关闭都能卸载；reduced-motion 下关闭和切屏不卡。
  5. 冷首屏 JS gzip ≤ 120 kB，4G 首屏可交互时间不退步。
- 全部通过：source env.sh && make test、前端单测、mock 手机/桌面 e2e、根与前端 npx tsc --noEmit、pnpm build:web、字号与对比度检查。不提交 git。
- 重新读完 PROGRESS.md 后在末尾追加「PROGRESS v10-U2 — 丝滑动效与渲染省电」，列出前后对比与截图路径。
