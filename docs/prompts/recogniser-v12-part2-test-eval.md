# v12 续做：测试集评测、地板训练、最终候选（识别 agent 提示词）

> 来源：2026-11-29 口径审计（`docs/reviews/v12-metric-audit-2026-11-29.md`）和产品走查（`docs/reviews/product-review-2026-11-29.md`）。v12 第一轮停在 11-29 01:49：41 类头和碎片保护已训练并选好阈值（`weights/recog-v4`，`evidence/recog-v4/val-ablation.json`），但只有验证集数字，测试集评测、测速、单元测试、地板训练、18274 集成的验证都还没做，PROGRESS 只写到第 1 步。本轮把它做完，并给出切不切换 8273 的结论。

在 /Users/chengzeyuan/Developer/savebrick 工作。先读：`docs/prompts/recogniser-v12-coverage-floor.md`（原任务，除下面明确改掉的地方外仍然有效）、`docs/reviews/v12-metric-audit-2026-11-29.md` 全文、`PROGRESS.md` 的 v11 和 v12 两节。工作区里未提交的 v12 改动（`api/shape.py`、`measure.py`、`nonbrick.py`、`foreground_pipeline.py`、`foreground_service.py`、`contour_clean.py`、`eval/test_foreground_api.py`、`catalog/classes-41.json`、`scripts/train_v12_head.py`、`tune_v12_pipeline.py`、`train_nonbrick_real.py`）就是你要接着做的东西，先通读再动手。

## 审计结论（已核实，直接采用，不用重新推导）

- 验证集 68.0%（v12，30 张验证图，628/923）和 70.4%（v11，50 张测试图，1274/1810）不是同一批图，不能比。v12 目前没有任何测试集数字。
- 训练没有混进 270 张留出验证场景。但阈值和碎片保护是在其中 120 张上从 2640 组里选的，所以验证集上的「四组最低 86.4%」偏乐观：最低一组只有 206 个有把握样本，再错 3 块就低于 85%。
- 原验收里的「旧默认 1173」不是 8273 的数字。1173 属于 `weights/shape`（2048 px）。8273 实际加载 `api/artifacts`，与 `weights/shape-baseline` 文件相同，它的现有结果是 1024 px 下测的（Blender 拥挤：错误入库 891，第一猜 787/1733，检出召回 0.7939，有把握错误 44）。
- `weights/recog-v4/config.json` 里的 `thresholds.validation` 是从 v3 原样带过来的旧数，只有 `thresholds.validation_v12` 是 v12 的。
- `scripts/tune_v12_pipeline.py:291` 注释写 85.5%，代码用 0.86。

## 本轮对原验收的修改

1. **主判据改为留出测试集**（`data/synth-bl` 和 `data/synth` 的 `test-spread` / `test-crowded`，共 220 张），不再是验证集。验证集数字只作辅助。**测试集只用来报数，不许再用它选阈值、选碎片参数、选训练轮次。**如果测试集不达标需要再调，只能回到验证集调，并在 PROGRESS 里写明测试集已经被看过几次。
2. **三方对比，口径写死。** 所有测试集数字都用 `eval/run_eval.py --max-side 2048`，同一批图，三份权重并排：
   - **现默认** = `api/artifacts`（即 8273 现在用的，等同 `weights/shape-baseline`），**用 2048 px 重跑**，不要引用 1024 px 的旧结果；另外先查清并写明 8273 线上实际用的长边上限（`api/server.py` 和网页上传尺寸），如果线上不是 2048，再按线上尺寸补跑一遍现默认；
   - **v11** = `weights/recog-v3`，直接用现有的 `eval/results/20261128-181736-bl-v3.json` 和 `…-184019-tj-v3.json`；
   - **v12** = `weights/recog-v4` 的最终配置。
3. **「错误入库不高于旧默认」改为**：Blender 拥挤错误入库不高于 v11 的 1230，同时报出与现默认（2048 px 重跑值）的差。原来的 ≤1173 作为争取目标，达不到要说明差在哪类错误。
4. **地板步骤照常做，但与分类头分开验收。** 训练照片今天下午到位（见第 4 步）。如果你开工时照片还没到，先做第 1–3 步并交付中间结论，不要等。

## 要做的事

1. **先补测试和清理（不占 GPU）。** 跑 `source env.sh && make test`、`uv run --frozen python -m unittest discover -s eval -p 'test_*.py'`、根目录和 `web` 的 `npx tsc --noEmit`。把 `recog-v4/config.json` 里 v3 留下的 `thresholds.validation` 改名为 `validation_v3_legacy`，修正 `tune_v12_pipeline.py:291` 的注释。确认 `api/server.py` 的默认配置没有被改动、新功能在默认配置里都是关闭的。
2. **测试集评测（23 类口径，三方对比）。** 按上面第 2 条跑。四组（Blender / three.js × 散开 / 拥挤）每组报：`shape_top1_matched`（附 命中/已匹配）、`detection_recall`、`wrong_inventory_all`、有把握精确率（附 对/总）、`wrong_inventory_confident`、有把握正确入库率、每张秒数。附结果 JSON 路径。
3. **测试集评测（41 类口径）。** 同一批图用 `--classes catalog/classes-41.json` 跑 v12。18 个新增类别逐类列出：样本数、第一猜、有把握精确率（附 对/总）。有把握样本少于 20 个的类别标注「样本不足」。
4. **拥挤组逐件配对。** Blender 和 three.js 的 test-crowded 上，v12 对 v11 按同一批已匹配目标逐件比较第一猜：都对、v11 对 v12 错、v11 错 v12 对、都错各多少，并给出配对检验的结论（例如 McNemar）。不要只比两个百分比。
5. **验证集同口径对照（辅助）。** 运行审计报告第 3 节给出的 `scripts/ablate_val.py` 命令，得到 v11 和 v12 在同一批 120 张上的四组数字；把 v12 这一项与 `val-ablation.json` 的 `chosen` 对照，说明调参脚本里模拟的碎片判定和实际流水线差多少。
6. **地板训练（原任务第 4 步）。** 训练照片在 `data/real-home/train-only/`（本机，已被 .gitignore 排除）。先列出照片清单（文件名、尺寸、是空表面还是带积木），确认没有与 `IMG_7618–7623`、`xhs-own-pile-01.jpg` 同名或同 SHA-256 的文件，再用 `scripts/train_nonbrick_real.py` 训练。**`IMG_7618–7623` 和 `xhs-own-pile-01.jpg` 只用于最终验收，不进训练，不用来调阈值；验收只跑一次，跑完不再改。** 需要调阈值时，从训练照片里自己留出 2–3 张做验证，并写明是哪几张。
7. **最终候选（原任务第 5 步）。** 把 41 类头、碎片保护、新的 nonbrick 头合进 `api.foreground_service:app` 的 `v12-candidate` 配置（18274），每项可单独开关。用这个**完整配置**把第 2 步的测试集指标再报一遍（`run_eval` 只覆盖分割和形状头，nonbrick 可能改变召回和错误入库），并报每个开关单独关掉时的数字。
8. **地板与速度验收。**
   - 地板：`eval/replay_batch_photo.mjs` + `home-floor-labels.json`，IMG_7619 / IMG_7621：网页可批量的地板框（目标 0 / 0）、地板框总数（目标至少减半）、目视为积木的框保留率（目标 ≥95%）。三项都与现默认并排。
   - 速度：原任务指定的六张照片单进程热推理，每张 ≤60 秒，相对现默认的中位数倍率 ≤1.25。另外单独报内置三张示例照片（`web/public/samples/`）在完整配置下的总秒数和分割 / 分类分项——产品走查量到现默认是 19.5 / 25.2 / 24.3 秒，目标是不变慢。
9. **回答一个产品问题。** 产品走查发现内置三张示例照片（长边 ≤1024 px）上，现默认的有把握检出只占 22/506、2/252、12/279。用 v12 完整配置对这三张各跑一次，报同样的三个数（检出 / 有把握 / 待确认 / other），并说明差异主要来自哪一部分（分类头、阈值、碎片保护、nonbrick）。这三张不是验收集，只报数，不据此调参。

## 交付

- 在 `PROGRESS.md` 的「PROGRESS v12」一节接着写（第 2 步起），不要改动别人的小节。每个数字给出结果文件路径。
- 开头单独一段「**结论：建议 / 不建议把 8273 切换到 v12**」，后面跟一张验收表：每条写 达标 / 不达标 / 没测，附数字。至少包含：
  1. 需人工补认图纸 ≤20（已有：0）；
  2. 测试集第一猜不低于 v11：Blender 散开 83.9%、拥挤 70.4%（配对检验无显著下降即算达标）；
  3. 测试集四组有把握精确率都 ≥85%，最低一组写出 对/总 和「再错几块跌破 85%」；
  4. Blender 拥挤错误入库 ≤1230（v11），争取 ≤1173；
  5. 四组检出召回相对现默认（2048 px）下降不超过 1 个百分点，有把握错误入库不上升；
  6. 地板三项；
  7. 速度两项；
  8. 测试与类型检查全过。
- 如果建议切换：写出切换 8273 的确切命令、回滚命令、切换后网页需要配合的改动（例如新增 18 类在网页零件目录里是否都有名称和缩略图）。**不要自己切换，不要重启 8273。**
- 如果不建议切换：写清楚卡在哪一条、差多少、你认为下一步该做什么。也可以建议「只切分类头、不带 nonbrick」之类的部分方案，但要有对应配置的完整数字。

## 约束

- 只改 `api/`、`eval/`、`scripts/`、`render/`、`catalog/classes-41.json`、`weights/recog-v4*/`、`evidence/recog-v4/`、`PROGRESS.md`。不改 `web/`、`core/`、`deploy/`、`docs/`。
- 不改 `api/server.py` 的默认配置；不停、不重启 5273、8273、8274。8274 正在把外网请求转给 8273，8273 被占用时线上用户会变慢——**长时间评测（第 2、3、7 步，约 3 小时 GPU）尽量串行跑，不要同时开多个评测进程**，并在 PROGRESS 里记下开始和结束时间。
- 不在评测运行时修改它正在 import 的文件。
- 实拍原图、训练照片、以实拍为底的叠加图都不放进 `evidence/`，只存数字、ID 和校验值；需要看图就放 `.tmp/`。
- 只报实际量到的数字。没跑的写「没跑」和原因。
- 不提交 Git，不推送。结束前停掉自己启动的所有进程（18274 可以留着，但要在交付里写明它开着以及用的配置）。
