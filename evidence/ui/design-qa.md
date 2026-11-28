# 界面还原验收

下表保留 v7 的逐页定稿对照。v9-U 的颜色截图与确认操作实测见后面的专项记录。定稿见 [13 张页面概念图](../../docs/design/concepts/)，右侧实测截图使用 390 × 844 CSS 像素、DPR 1。真实积木依图纸坐标渲染。表格记录各页的还原结果和仍可见的差异。

| 页面 | 实测 | 定稿对照 | 已核验 | 还差什么 |
| --- | --- | --- | --- | --- |
| 首页 | [01](01-home.png) | [对照](compare-01.png) | 凸点入口卡、红色拍照按钮、黄色复用库存按钮与放大的入口插画 | 标题使用系统粗体，定稿的标题有立体描边 |
| 选目标 | [02](02-target.png) | [对照](compare-02.png) | 件数胶囊、星级、变体标签与图纸原色暖光缩略图 | 真实图库以尺寸筛选和两列卡片浏览，定稿为横向分组货架 |
| 拍照引导 | [03](03-photo-guide.png) | [对照](compare-03.png) | 同意弹层、持机方向、正反例、拍照与相册入口 | 系统相册与相机的权限对话框仍需在实体手机核对 |
| 识别中 | [04](04-recognizing.png) | [对照](compare-04.png) | 实拍图、扫描线、砖砖和动态积木格 | 识别服务结束后才返回轮廓，等待时只有扫描线 |
| 结果页 | [05](05-results.png) | [对照](compare-05.png) | 结果徽章宽 246px，所在卡宽 358px；小黄鸭先确认，推荐图至少 120px | 待确认时保留黄色徽章与单一主操作，见定稿修订要求 |
| 确认零件 | [06](06-confirm-part.png) | [对照](compare-06.png) | 实拍裁剪保留邻件；候选高 80px、缩略图 68px、名称 20px | 无 |
| 图纸详情 | [07](07-plan-detail.png) | [对照](compare-07.png) | 默认图纸原色，可查看库存色；磁贴取背墙 maxZ 面；缺件可预习 | 磁贴说明较长，用料清单的一部分需向下滚动；磁铁规格待实测 |
| 分步搭建 | [08](08-build.png) | [对照](compare-08.png) | 3D 区高 474 / 844px；积木进度格、按形状和颜色合并的数量卡及黄色找件按钮 | 先前搭好的零件用半透明处理，保留下一步摆放位置 |
| 照片找零件 | [09](09-find-part.png) | [对照](compare-09.png) | 打开即定位目标，原亮度轮廓、暗背景、光圈、箭头与全图位置；支持双指缩放 | 主图用实拍红色 2×4 薄板；三张内置照片最长边为 1024px，极小物体的纹理受原图限制 |
| 完成页 | [10](10-complete.png) | [对照](compare-10.png) | 大幅成品、欢呼的砖砖、短彩纸动画、作品次数及配色切换 | 实际渲染与定稿里的插画成品外形随所选图纸而变 |
| 我的零件 | [11](11-my-parts.png) | [对照](compare-11.png) | 三组真实库存、增减数量、手动添加和补拍；操作键触控范围至少 48px | 相同实物合并为一行数量，行数随识别结果而变 |
| 我的作品 | [12](12-my-works.png) | [对照](compare-12.png) | 五件实际完成的作品，刷新和从详情返回后仍能打开；另有[空状态](12-empty-works.png) | 无 |
| 设置与隐私 | [13](13-privacy.png) | [对照](compare-13.png) | 照片去向、四类本机记录、统计开关、二次确认清除 | 无 |

选目标卡与详情使用同一场景的材质、灯光和图纸配色。两张图分别来自浏览器中的实际卡片和可旋转的详情视图。[同一款拱门底座对照](thumbnail-detail.png)

## v9-U 颜色与首屏推荐

- 形状、数量和关键色都够，显示绿色“能拼！”。普通零件实际换色时才显示“会用你手上的颜色”。180 张原始图纸分别使用自己的库存时，误报换色的图纸由 27 张降到 0 张。41 张有原生多色区域的图纸各抽走一块，缺件色错误由 41 张降到 0 张。[180 款前后回归明细](colour-states/placement-regression.tsv) · [完全按图纸原色](colour-states/green-exact.png) · [普通零件替色](colour-states/green-after-confirm.png)
- 小黄鸭形状和数量齐全，仅少一块黑色圆薄板时，结果与推荐页将它放进“马上能拼”。结果卡、指定目标和详情页都显示“换个颜色也能拼”，并注明“想和图上一样：再找 黑色 1×1 圆薄板 ×1”。有尚待确认的黑眼时也可以直接用现有库存开始。星星杯垫还验证了相同固定件缺六块的数量显示。[结果](colour-states/next-blue-results.png) · [推荐](colour-states/next-blue-plans.png) · [指定目标](colour-states/next-blue-target.png) · [详情](colour-states/next-blue-detail.png) · [星星杯垫](colour-states/blue-important-colour.png)
- “再找 N 块就能拼”只收形状或数量尚缺的图纸。四件长椅已能拼、九件耳钉盒还缺五块时，缩略图按 1、3、1 分别列出缺件。已逐张核对本节全部 9 张 390 × 844 手机截图。[结果页](colour-states/small-results.png) · [推荐页](colour-states/small-plans.png)

## v9-U2 目标图纸确认复审

用 IMG_7620 的目测清单照实作答时，公园长椅、运河小轮船和小相框底座各用了 12、32、24 次点击，最终分别还缺 2、6、9 块。三款都保留缺件状态。三次回放合计入库的 11 件次，逐个模具均与已知目测一致。正式逐件标注交付前，这些数字只代表本次复审。下节保留上一轮“接受全部候选”的历史基线。[新旧诚实回放与截图](target-review/README.md)

## v9-U 目标图纸确认（历史基线）

IMG_7620 回放使用同一张家庭照片、同一份原型输出和相同的三张图纸。每次都从目标结果页开始，以首次出现绿色“能拼！”结束。长椅、小轮船、冰箱贴底座分别从 5、10、24 次点击降到 2、4、4 次。每页最多四块，显示实物裁剪和图纸候选。看不清可以逐件放大、改选或跳过；关闭本页也不会确认它。实际相机照片只在本机读取，证据目录保存宽 224 像素的界面缩图。[旧版逐次点击](target-review/old.json) · [新版逐次点击](target-review/new.json) · [底座核对界面](target-review/new-base-a-frame-review.webp)

这组回放按用户认可候选来计数，照片没有逐件人工真值。脚本另验了取消、跳过和改选后的库存；对候选的认可与识别准确率分别记录。[浏览器回归脚本](../../e2e/target-review-effort.mjs)

## 照片找件

每张照片挑 3 个不同实物，从搭建页打开找件弹层，以下截图均保留自动定位后的初始视图。

| 照片回放 | 实拍目标一 | 实拍目标二 | 实拍目标三 |
| --- | --- | --- | --- |
| real01 毛巾 | [绿色 4×6 薄板](find-real01-d177.png) | [白色 2×4 砖](find-real01-d484.png) | [黄色 4×6 薄板](find-real01-d589.png) |
| real02 堆叠 | [左边的白色 2×4 砖](find-real02-d123.png) | [右边的白色 2×4 砖](find-real02-d124.png) | [深红色 1×4 砖](find-real02-d29.png) |
| real03 收纳箱 | [红色 2×4 薄板](find-real03-d158.png) | [蓝色 2×8 薄板](find-real03-d198.png) | [绿色 2×8 薄板](find-real03-d302.png) |

堆叠照片右侧白砖原被判断为米色，经过库存页手动校正后再匹配。对相同画面逐像素比较，目标内 8,084 个像素平均亮度保留 100%，背景 148,321 个像素为原先的 40%。另传 2400×1600 的照片实测，找件层读取 2048×1365 的本机上传版本。双指可改变视窗宽度及中心，减少动态效果开启时关闭箭头跳动。

## 手机流程

三种设备均从首页选目标、同意、从相册上传配套照片、逐块确认、进详情、找件、刷新续拼，最后完成并打开作品页。测试以 real01 回放隔离识别服务，iPhone 使用 WebKit，Pixel 使用 Chromium。证据目录内含各步截图。

| 设备描述 | 图纸 | 过程截图 |
| --- | --- | --- |
| iPhone 13 | 小黄鸭 | [完整流程](devices/iphone-13/) |
| iPhone 15 | 薄荷纽扣碟 | [完整流程](devices/iphone-15/) |
| Pixel 7 | 三人冠军领奖台冰箱贴底座 | [完整流程](devices/pixel-7/) |

从拍照与上次库存两个入口出发也重新跑过三种目标，均在第 2 步刷新、从照片定位零件并完成。小黄鸭确认 6 块、搭 5 步，薄荷纽扣碟确认 4 块、搭 2 步，三人领奖台底座确认 5 块、搭 6 步。[六条路径的逐步截图](flows/)

## v7 自动化与性能

| 检查 | 结果 |
| --- | --- |
| 色彩、字号、生产包 | 17 组文字与背景通过 4.5∶1，最低 5.17∶1。字号检查通过，另外用独立的 13px 样例验证能触发构建门槛。TypeScript 和生产构建通过。 |
| 单元测试 | 核心 400 项、前端推荐 11 项全部通过。包括同形同色零件同时出现在身体和眼睛、非关键替色、同区域混色以及绿小款配蓝大款的情形。 |
| 首屏冷加载 | 实际请求 JS 压缩正文由 253.54 kB 降至 102.58 kB。相同 4G 节流及 CPU 设置下，点击拍照并看到同意弹层的三次中位数由 2.216 秒降至 1.684 秒。[测量方法与条件](../../PROGRESS.md#首屏与生产构建) |
| 缩略图 | 验证 180 个库 ID 与暖光图片逐一对应，全部为带可见几何的 256×256 WebP。首页、选目标、引导均无 Three.js 请求。进入目标页后在 IndexedDB 读到 6 张可见缩略图，进入推荐后才请求 3D 分块。 |
| 端到端 | 手机和桌面两组共 12 项，单次运行全部通过（6.5 分钟）。含 2 项示例回放、6 项从识别服务到搭建完成的流程、4 项拥挤照片验证。 |
| 设备与存储 | 三设备最终路径共 46 张截图，每屏可见文本至少 14px。WebKit 对 3072×2048 HEIC 转出 2048×1365 JPEG 且刷新可恢复，Chromium 对不支持的 HEIC 提示导出 JPEG 或重拍。 |

## 改动文件

| 用途 | 文件 |
| --- | --- |
| 设计系统与构建门槛 | [Bricks.tsx](../../web/src/design/Bricks.tsx)、[bricks.css](../../web/src/design/bricks.css)、[tokens.css](../../web/src/design/tokens.css)、[check-fonts.mjs](../../web/src/design/check-fonts.mjs)、[check-contrast.mjs](../../web/src/design/check-contrast.mjs)、[styles.css](../../web/src/styles.css)、[package.json](../../package.json) |
| 入口与导航 | [App.tsx](../../web/src/App.tsx)、[Home.tsx](../../web/src/screens/Home.tsx)、[Target.tsx](../../web/src/screens/Target.tsx)、[PhotoGuide.tsx](../../web/src/screens/PhotoGuide.tsx)、[Recognizing.tsx](../../web/src/screens/Recognizing.tsx)、[entry-views.css](../../web/src/screens/entry-views.css) |
| 匹配与库存 | [recommend.ts](../../web/src/recommend.ts)、[推荐回归](../../web/src/recommend.test.ts)、[types.ts](../../web/src/types.ts)、[Results.tsx](../../web/src/screens/Results.tsx)、[Plans.tsx](../../web/src/screens/Plans.tsx)、[DetectionReview.tsx](../../web/src/screens/DetectionReview.tsx)、[Inventory.tsx](../../web/src/screens/Inventory.tsx)、[InventorySheets.tsx](../../web/src/screens/InventorySheets.tsx)、[result-views.css](../../web/src/screens/result-views.css) |
| 搭建、找件与收藏 | [Assembly.tsx](../../web/src/screens/Assembly.tsx)、[Detail.tsx](../../web/src/screens/Detail.tsx)、[Build.tsx](../../web/src/screens/Build.tsx)、[Done.tsx](../../web/src/screens/Done.tsx)、[build-views.css](../../web/src/screens/build-views.css)、[ui.tsx](../../web/src/ui.tsx)、[Works.tsx](../../web/src/screens/Works.tsx)、[Settings.tsx](../../web/src/screens/Settings.tsx)、[collection-views.css](../../web/src/screens/collection-views.css) |
| 缩略图 | [Thumb.tsx](../../web/src/three/Thumb.tsx)、[thumbs.ts](../../web/src/three/thumbs.ts)、[thumb-cache.ts](../../web/src/three/thumb-cache.ts)、[暖光预渲染](../../web/public/thumbnails/warm-2/)、[重新生成命令脚本](../../e2e/warm-library-thumbs.mjs) |
| 手机、隐私与存储 | [dev-lan.mjs](../../web/src/dev-lan.mjs)、[CORS 配置](../../api/server.py)、[api.ts](../../web/src/api.ts)、[state.ts](../../web/src/state.ts)、[persist.ts](../../web/src/persist.ts)、[index.html](../../web/index.html)、[manifest](../../web/public/manifest.webmanifest)、[主屏幕图标](../../web/public/app-icons/)、[README 试用说明](../../README.md) |
| 验收 | [首屏测量](../../e2e/measure-entry.mjs)、[拥挤照片真实响应选择器](../../e2e/robust.spec.ts)、[三设备流程](../../e2e/mobile-gallery.mjs)、[关键色与小堆浏览器回归](../../e2e/next-tier.mjs)、[进度与真机检查清单](../../PROGRESS.md) |
