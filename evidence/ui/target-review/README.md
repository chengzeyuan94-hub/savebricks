# IMG_7620 实拍复审核对

[当前生效的验收指标与数据来源](current.md)

三张图纸诚实核对后都仍缺件。新版合计点了 **68 次**，v9-U 用相同判断点了 **122 次**。新版三个独立库存共有 **11 次入库，涉及 6 个不同实物框**。逐条核对形状，并打开「我的零件」核对数量、模具和色号，11 次均有用户复审支持。没有一张图纸达到绿色，所以“错件进入绿色为 0”本身不足以检验入库质量。[新版逐次操作和库存](honest-after.json) · [v9-U 同条件实测](honest-before.json)

| 图纸 | 诚实点击，v9-U → 新版 | 新版选单件 / 按「都不是」/ 接受整组 | 可用库存，旧 → 新 | 两版终态，匹配 / 所需 | 新版错误入库 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 公园长椅 | 28 → 12 | 1 / 8 / 1 组（2 块） | 4 → 3 | 2 / 4，还差 2 | 0 / 3 |
| 运河小轮船 | 54 → 32 | 4 / 22 / 0 | 5 → 4 | 3 / 9，还差 6 | 0 / 4 |
| 小相框冰箱贴底座 | 40 → 24 | 4 / 15 / 0 | 4 → 4 | 1 / 10，还差 9 | 0 / 4 |

每案使用独立的空库存。计数从目标结果页开始，到绿色出现或当前可核对候选用尽为止，包括点开核对层、进入单件、改选、拒绝、接受整组等真实按钮点击。三案各打开一次弹层。打开后的判断画面数依次为 27 → 11、53 → 31、39 → 23，含逐件纠错页。进入库存做终态审计和另行测试的刷新、换目标均在计时之外。

**判定来源。** 本次正式家庭标注目录 `data/real-home/labels/` 尚未交付。使用用户对 16 个实物框的复审意见，其中 7 个有可接受模具，4 个是局部、阴影、合并框或目录外物体，5 个砖板无法区分。原始 87 个检测中的另 71 个单列为未评审。未评审、看不清、明确无效、正确模具不在可见选项中时均点「都不是」。这份复审给出形状，单件颜色在本次沿用了照片识别值，尚无逐件人工颜色依据。[逐框复审清单](../../../e2e/fixtures/IMG_7620-shape-review.json) · [原始 87 个检测](../../real-home/pred/IMG_7620-proto-2048.json)

**非绿色的库存也逐件检查。** 长椅最终入库 d60＝3710、d62＝3004、d86＝3020。轮船为 d39＝3005、d57＝3710、d62＝3004、d86＝3020。底座为 d17＝3001、d39＝3005、d57＝3710、d60＝3710。例如 d57、d60 即使在底座中被核对，仍选照片所支持的 1×4 板 3710。d69 的正确模具 3666 未出现在它的三项候选中，长椅、底座的回放都拒绝了该次入库。分框记录和结果页中真实库存行的数量均可核对。[新版库存明细](honest-after.json)

**跨图纸带入同一库存。** 在长椅结束后刷新，再不换照片地依次选择底座和轮船。长椅的 3 个确认、8 个「都不是」全部保留。换第二张、第三张图纸时，先前处理的 11、27 个框均未被再次提问。三张走完仍是一次照片回放，6 个实物保持各自模具，37 个被拒绝的框继续留在库存之外。[跨图纸完整编号](honest-after.json)

## 单件候选与截图

d17 的实拍模具是 2×4 砖。新版按识别原序给出 3001、3020、3032，第三项是底座需要的 4×6 板。实际选择第一项 3001。三个按钮在 390px 宽视窗中都约为 113 × 138 CSS 像素，外观相同，无预选。此页仅有单件候选和「都不是」。d30 是阴影，三项都拒绝。回归对新版所有批量项断言形状等于原始第一猜、该形状分至少 0.05、颜色为原始第一颜色。对每个单件页都检查原序、等宽等高、无预选、无整组确认按钮。[d17 单件页](honest-after-d17-ballot.webp) · [d30 阴影的单件页](honest-after-d30-ballot.webp)

| 图纸 | v9-U 核对页 / 终态 | 新版核对页 / 终态 |
| --- | --- | --- |
| 公园长椅 | [开始](honest-before-mini-bench-four-review.webp) · [结果](honest-before-mini-bench-four-result.webp) | [开始](honest-after-mini-bench-four-review.webp) · [结果](honest-after-mini-bench-four-result.webp) |
| 运河小轮船 | [开始](honest-before-handful-canal-boat-review.webp) · [结果](honest-before-handful-canal-boat-result.webp) | [开始](honest-after-handful-canal-boat-review.webp) · [结果](honest-after-handful-canal-boat-result.webp) |
| 小相框冰箱贴底座 | [开始](honest-before-base-a-frame-review.webp) · [结果](honest-before-base-a-frame-result.webp) | [开始](honest-after-base-a-frame-review.webp) · [结果](honest-after-base-a-frame-result.webp) |

截图均为 224 × 484 WebP。脚本从本机选取 1536 × 2048 的原照片，在浏览器里拦截识别请求并返回原有检测，完整照片和原尺寸截屏均未写入证据目录。

## 历史的全收 10 次

此前 v9-U 的“长椅 2 次、轮船 4 次、底座 4 次”记录的是逐页接受所示建议的路径。三个绿色库存共入库 23 次。用同一份独立复审回看，**11 次明确错误、7 次看不清、5 次有形状依据**。长椅是 2 错 / 0 看不清 / 2 对。轮船 3 / 4 / 2。底座 6 / 3 / 1。该历史记录与上面的诚实点击分别保存。[v9-U 全收点击与入库](new.json) · [更早的逐件版历史记录](old.json) · [长椅](new-mini-bench-four-review.webp) · [轮船](new-handful-canal-boat-review.webp) · [底座](new-base-a-frame-review.webp)

## 独立复跑当前版

从项目根目录开一个终端启动当前界面：

```bash
VITE_API=http://127.0.0.1:5487/replay pnpm exec vite --config web/vite.config.ts --host 127.0.0.1 --port 5487 --strictPort
```

另开一个终端运行：

```bash
node e2e/home-replay-truth.mjs
node e2e/target-review-effort.mjs after
```

需要本机 Chrome、项目 Python 与 Pillow，以及本地未入库的 `data/real-home/img2048/IMG_7620.jpg`。可通过 `PYTHON` 指向装有 Pillow 的 Python。仅测当前版时，只需 5487。若需复跑旧对照，可将冻结的 v9-U 界面按相同方式设为 `127.0.0.1:5486`、API 设为 `http://127.0.0.1:5486/replay`，再在当前仓库执行 `node e2e/target-review-effort.mjs before`。所有回放仅连自己的本地预览源，识别 POST 由 Playwright 拦截。公共数据按归档 ID 原顺序还原同一版 180 款索引并验 SHA，追加图纸不会改变样本。[浏览器回归](../../../e2e/target-review-effort.mjs) · [隔离回放配置](../../../e2e/target-review-replay.mjs)

正式家庭标签交付后，脚本整轮切换为正式标签，记录文件、SHA 与覆盖数量。未匹配、未评审和难判仍走拒绝，整轮不会混入这 16 框的目测意见。完整正式结果与截图以 `formal-<标签SHA前12位>-` 开头，未完整交付的明细以 `formal-partial-` 开头。执行 `node e2e/target-review-effort.mjs after --require-formal` 可只跑正式验收。标签尚不可用时命令以状态码 2 退出，不写入目测结果。三个目标、断言和全库存审计通过，且标注声明整图完整或没有未评审框后，脚本才会原子更新 current.md。上面的手工复审对照和 `honest-*` 文件继续作为历史记录。[家庭标签读取规则](../../../e2e/home-replay-truth.mjs)
