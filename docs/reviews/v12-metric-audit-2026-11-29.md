# v12 指标口径核实（只读审计）· 2026-11-29

## 结论

1. **68.0% 和 70.4% 不能直接比。** 68.0% 是 v12 在 Blender 拥挤**验证图 30 张**上的 23 类第一猜（628/923）。70.4% 是 v11 在 Blender 拥挤**测试图 50 张**上的第一猜（1274/1810）。两边「第一猜」的算法基本一致，差别在于图片不是同一批。
2. **同口径下 v12 比 v11 高还是低，现在无法判断。** 现有文件里没有 v11（`weights/recog-v3`）在这 120 张上的数字。最接近的是同一个分类头、但没开碎片合并的 70.5%（607/861），口径不同，不能用来判定。
3. **单看 30 张也分不出高低。** 628/923 的 95% 置信区间是 65.0%–71.0%，1–2 个百分点的差落在噪声里。
4. **验证集没有混进训练。** v12 和 v11 的训练场景，与 270 张留出验证场景（包含这 120 张）的交集都是 **0**。v12 的特征缓存比训练脚本早生成，但缓存里的样本数和标签序列与「锁定排除」逻辑逐条吻合。
5. **验证集数字偏乐观。** 这 120 张同时被用来选阈值和碎片保护参数，所以在它上面报的精确率偏高。v11 也一样。
6. **验收 10 条里，只有 1 条有同口径数据**（覆盖：0 张需人工补认，按类别清单推算）。1 条只有在调阈值的同一批图上测的数（四组精确率最低 86.4%）。其余 **8 条尚无同口径数据**。
7. **另有一个口径错误。** 验收里的「1173（旧默认）」其实不是 8273 默认识别器的数字，而是 v11 的起点 `weights/shape`。8273 默认识别器的对应数字是 891，而且是在 1024 px 下测的。详见第 6 节。

下文中，「事实」指从文件或代码直接读出、或用 `python3 -c` 从 JSON 算出的结果。「推测」会单独标出。

---

## 1. 每个数字的出处（H1–H4）

### H1：成立，但要补一个细节

事实：
- **数字本身。** 0.6804 出自 `evidence/recog-v4/val-ablation.json` → `chosen.metrics.m23.groups["synth-bl/train-crowded"]`：
  - targets 1128，matched 923，top1 0.6804（628/923）；
  - conf 369，conf_ok 320，conf_prec 0.8672；
  - wrong_all 470，wrong_conf 49。
- **张数。** 这一组只有 **30 张**，不是 120 张。120 张是 4 组 × 30 张：`weights/recog-v3/config.json` → `thresholds_source.images` 每组 30 个 stem。
- **场景名单来源。** `scripts/tune_v12_pipeline.py:33-34`、`:246-247` 直接读 `weights/recog-v3/config.json` 的 `thresholds_source.images`。图片在 `data/synth-bl/train-crowded/`（`:50-54`）。`weights/recog-v4/config.json` 里的名单与 recog-v3 的完全相同（逐项比较结果为 True）。
- **计算位置。**
  - `eval_config` 在 `scripts/tune_v12_pipeline.py:125-228`；
  - top1 = top1_ok / matched，见 `:207`；
  - 23 类口径在 `:227`（`summarize(classes_23, 23, targets23)`）。
- **用的权重。** 采集记录时用 `--weights` 的默认值 `weights/recog-v4-stage`（`:233`、`:252`）。它的 `head.pkl` / `head_meas.pkl` 与 `weights/recog-v4` 的 SHA 相同（`1b95d00b1504` / `48bc495ca1a7`）。

### H2：成立

事实：
- **数字本身。** `evidence/recog-v3/compare-v3.md:16`：「Blender test-crowded（50 张）形状 top-1（已匹配）」，recog-v3 列为 70.4%。散开 83.9% 在 `:5`（60 张）。
- **原始结果文件。** `eval/results/20261128-181736-bl-v3.json`（`compare-v3.md:67`）：
  - `weights = weights/recog-v3`，`max_side = 2048`，`classes` 为 23 类；
  - `subsets["test-crowded"]`：images 50，gt_targets 2183，`raw.matched_total` 1810，`raw.shape_top1_hits` 1274，`shape_top1_matched` 0.70387；
  - `subsets["test-spread"]`：images 60，matched 1105，hits 927，0.83891。
- **计算位置。** `eval/run_eval.py:343`（`shape_top1_hits / matched_total`）。
- **集合。** 220 张留出测试集 = Blender 60 + 50、three.js 60 + 50（`compare-v3.md` 各行表头）。目录是 `data/synth-bl/test-*`，与 train 目录分开。

### H3：成立

事实：两个数一个来自 train 目录里的 30 张留出验证图，一个来自 test 目录里的 50 张测试图，没有任何重叠的图。要比，只能二选一：
- 让 v11 在同一批 120 张上按同样定义重算；
- 或者让 v12 在 50 张 test-crowded 上用 `run_eval` 重算。

现有文件里两样都没有，见第 3 节。

### H4：成立

事实：
- **"none" 是什么。** `ablations[0].name = "none"`，`fragment_guard = {"enabled": false}`，用的是固定的 v3 阈值：reject 0.10 / prob 0.93 / margin 0.02 / small 0.97（`scripts/tune_v12_pipeline.py:260-267`、`:278-280`）。
- **它不是 v11。** 它用的是和 chosen 同一份 records，也就是 v12 的 41 类头（`:248-252`）。
- **它的数字。** m23 Blender 拥挤 top1 0.6815（629/923），conf_prec 0.8404，wrong_all 486。

---

## 2. 「第一猜」定义对照

| 项目 | `eval/run_eval.py`（产出 70.4%） | `scripts/tune_v12_pipeline.py`（产出 68.0%） | 对 v12 数字的影响 |
|---|---|---|---|
| 分母 | 已匹配目标 `matched_total`（`:248`、`:343`） | 已匹配目标 `matched`（`:179-180`、`:207`） | 一致 |
| 匹配 | IoU ≥ 0.5，贪心一对一，对所有实例匹配（`match_detections` `:141-172`） | 同一个函数（`:29`、`:75`） | 一致。匹配不依赖类别清单，所以同一套分割下，23 类和 41 类的已匹配集合相同 |
| `visible_frac` 过滤 | test-spread 不过滤；其他要求 ≥ 0.6（`build_gt` `:119-122`） | subset 按组设成 test-spread / test-crowded，走同一个 `build_gt`（`:72`、`:74`） | 一致 |
| 真值类别 | `--classes` 23 类，`gt_parts` 只含这 23 类（`:215-216`） | 用 41 类建真值，m23 中真值不在 23 类时记为 None（`:88-89`），不进入 matched | 一致：23 类以外的件都不是目标 |
| `other` 目标 | 不是目标；被识别成目录件时算 fp，计入 wrong_all（`:237-245`） | truth 为 None 且预测成目录件时计入 wrong_all（`:183-185`） | 一致 |
| 标签映射 | 预测不在 classes 中就算 `other`（`public_shape` `:175-181`） | 预测不在 23 类中就算 OTHER（`:177`）。41 类头预测成新增 18 类之一时，对 23 类真值算错 | 定义一致，v11 头本来也不会输出这 18 类。不是口径偏差，而是 41 类头真实新增的一种错误 |
| 阈值和拒收的时机 | 在 `finalize_predictions` 之后读 `shape.part`（`api/shape.py:1198`，`api/server.py:63-76`） | 也在之后：`shape.finalize_predictions(all_preds)`（`:171`），然后才统计 | 一致。v12 的 reject 是 0.22，v11 是 0.10，更多预测会变成 OTHER，使 v12 偏低。实测只少 1 块：none 629 → chosen 628 |
| 碎片保护 | v11 没有 | 对匹配后的记录**模拟**碎片判定（`:156-167`），再进 finalize。被拒收的设为 OTHER（`api/shape.py:820-828`） | 会让 v12 偏低（被拒收的真件算错），也可能偏高（见下一行） |
| 碎片判定的输入 | 不适用 | 模拟时：长边用外接框 `max(bw, bh)`，比例尺取框中心（`:90-97`），同色环只看 `inside_parent`（`:107`、`:166`）。线上 `weights/recog-v4` 实际运行时：长边用最小外接矩形 `rect["long"]`、比例尺取掩码质心（`api/measure.py:540`、`:556-558`），同色环条件是 `ring_same_colour` 或 `inside_same_colour_parent`（`api/shape.py:1095-1098`） | **方向无法确定。** 0.6804 不一定等于把 `weights/recog-v4` 放进真实流水线跑出来的数，要用真实入口重跑（第 7 节） |
| 碎片合并 | 由权重配置决定（`:440-445`）；recog-v3 为 `merge_fragments: true` | 由 v4-stage 配置决定（`:38-43`），为 true | 一致 |
| 没有 shape 的检测 | 已匹配但没有 shape 时，`public_detection` 给出 `other`，计入分母并算错（`api/server.py:72-76`） | 只统计带 shape 的检测（`:76`） | v12 略偏高。这类检测出现在掩码为空或裁剪失败时，量很小，具体多少无法从现有文件确定 |
| 长边上限 | 2048（bl-v3.json `max_side`） | 2048（`:238`） | 一致 |
| 图片 | 测试集 50 张 | train 目录里的留出验证图 30 张 | **这是主要差别** |

小结：两个脚本对「第一猜」的定义基本一致。不能比的原因是**图片不同**。另外有两处会让 v12 的验证数字和线上实际表现对不上：碎片判定是模拟的，以及 reject 0.22 的影响（实测只少 1 块）。

---

## 3. 同口径下 v11 是多少

**现有文件里没有。** 已经查过的文件都不是「`weights/recog-v3` 完整配置 + 这 120 张 + 同样定义」：

| 文件 · 名称 | 分类头 | 碎片合并 | 阈值 | Blender 拥挤 top1（30 张） | Blender 散开 top1 | 为什么不算同口径 |
|---|---|---|---|---|---|---|
| `ablate-val-optB.json` · `2b_rerank_head_optB` | optB 测量头，与 recog-v3 **同一份** `head.pkl` / `head_meas.pkl`（SHA `690f6a8baa88` / `52603b68e210`） | 关（`scripts/ablate_val.py:327`，第三个参数为 False） | 裁剪验证阈值 0.10 / 0.72 / 0.04 | **0.7050**（matched 约 861） | 0.8142 | 没开碎片合并，det_recall 只有 0.7633（v12 为 0.8183），已匹配集合不同；也没开俯视歧义和一致性条件（这两项只影响 uncertain，不影响 top1） |
| `ablate-val-merge.json` · `5_merge_only` | `weights/shape` 基础头 | 开 | 基础阈值 | 0.6761 | 0.7652 | 分类头不是 v11 |
| `previous-thresholds-val.json` · `w:weights/shape-pipethr` | `weights/shape` | 关 | 旧流水线阈值 | 0.6771 | 0.7652 | 分类头不是 v11 |
| `ablate-val.jsonl` · `0_base` 等 | `weights/shape` | 关 | — | 0.6771 起 | — | 分类头不是 v11 |
| `weights/recog-v3/config.json` · `thresholds.validation` | recog-v3 | 开 | 最终阈值 | 没有 top1 | 没有 top1 | 只有有把握精确率：散开 420/454、拥挤 436/512 |
| `.tmp/tune-v3-records.pkl` | recog-v3-stage | 开 | 阈值之前 | — | — | 记录格式是 (kind, pred, truth)，没有组键，分不开 Blender 和 three.js（`eval/tune_pipeline_val.py:131-132`）；读取还要 unpickle `api.shape` 的对象，不用 |

另外一点事实：v12 的 m23 已匹配数（609 / 923 / 645 / 879）与 `5_merge_only` 的完全相同，例如 Blender 拥挤 det_recall 都是 0.8183。这说明在这些脚本里，已匹配集合只由分割决定。所以 recog-v3 的同口径结果会用**同一批 923 个已匹配目标**，可以逐件配对比较。

推测（不能作为判定依据）：optB 头在不合并时是 70.5%，合并碎片后已匹配集合会变。在 `weights/shape` 上，合并前后的 top1 只差 0.1 个百分点（0.6771 → 0.6761）。所以 v11 在这 30 张上大概在 70% 左右，可能比 v12 的 68.0% 高 2 个百分点上下，但这个差距小于样本噪声。

### 能产出这个数字的命令（不要现在运行）

不要现在运行。它会加载 DINOv2，并占用 MPS。

```bash
cd /Users/chengzeyuan/Developer/savebrick && source env.sh && \
RAW_MASK_CACHE=.tmp/raw-cache-val SEG_CACHE=.tmp/seg-cache-val \
.venv/bin/python scripts/ablate_val.py ablate --per-set 30 --max-side 2048 \
  --extra-weights weights/recog-v3,weights/recog-v4 \
  --only w:weights/recog-v3,w:weights/recog-v4 \
  --out .tmp/audit-v12-val-same-metric.json
```

- **场景名单。** `val_scene_list(30)`（`scripts/ablate_val.py:34-43`）用的抽样方式与 `tune_pipeline_val.py:103-106` 相同。我按 `api/train.py` 的拆分逻辑只读重放了一遍，抽出的名单与 `weights/recog-v3/config.json` 里的 120 个 stem **顺序也完全一致**（4 组都是 True）。
- **配置。** 每份权重读自己的配置，包括分割合并（`:347-350`）、阈值，以及 v4 的碎片保护（`api/shape.py:399`）。SAM 只读缓存（`:57-65`）。所以 v4 这一项给出的是**真实入口**的数字，可以用来检验 0.6804 的模拟值。
- **口径。** top1、wrong_all、conf_prec 的定义与 `tune_v12_pipeline.py` 的 m23 相同（`scripts/ablate_val.py:204-246`），另外还多给 det_recall。
- **预计耗时。** 按过去同一脚本的记录，每份权重 260–360 秒（`ablate-val-optB.json` 的 `elapsed_s` 为 359.0 和 264.5；`previous-thresholds-val.json` 为 277.3）。两份权重加上模型加载，**约 10–15 分钟**。v4 头更大（4 个模型集成），可能更慢，具体无法确定。
- **前提。** `.tmp/seg-cache-val`（480 项）和 `.tmp/raw-cache-val`（171 项）都在。分割缓存的键包含分割设置（`eval/run_eval.py:47-53`）。识别 agent 改了 `api/contour_clean.py`，如果合并逻辑变了，可能缓存不命中而报错（CACHED_ONLY 模式），这一点无法提前确定。

---

## 4. 验证集有没有泄漏

### 拆分怎么做

事实：
- **按场景分组。** 训练和验证的分组键是 `f"{tag}{setname}/{stem}"`（`api/train.py:262`），也就是按场景分，不按实例分。`split_scene_rows` 打乱分组后取 15% 作为验证（`:295-300`）。
- **270 张名单怎么来。** `validation_images()` 用 `Random(SEED)` 按 `split_refs` → 四个场景集的顺序重放这次拆分（`eval/tune_pipeline_val.py:45-70`）。名单没有存成文件，只能重放。
- **我的重放结果**（只用标准库读 meta JSON，没有加载模型）：
  - 各组验证场景数为 90 / 90 / 45 / 45，共 **270**；
  - 验证 crop 数为 1600 / 1600 / 1451 / 1600，与 `.tmp/train-23.log` 的记录一致；
  - 每组训练场景 ∩ 验证场景 = **0**。

### v12（`scripts/train_v12_head.py`）

事实：
- **排除逻辑。** `:253-259` 先锁定 `validation_images("catalog/classes-23.json", 2500, 8000, 1600, 0.28)`。然后在 `:316-325` 按「组键 + stem」把这些 stem 全部排除，再取训练行。
- **交集。** 按当前脚本重放，四组训练场景（510 / 510 / 255 / 255）与锁定的 270 张交集为 0，与 120 张交集也为 0。
- **缓存的疑点。** 产出权重的那次训练读的是缓存 `.tmp/v12-41cls-features.npz`（01:11:07，`:245-251`），而脚本最后修改时间是 01:27:48，缓存在先。缓存里没有 stem，不能逐 stem 证明。
- **按标签序列核对缓存**（只读，用 `.venv/bin/python` 加载 npz）：
  - **验证侧。** 四组缓存标签序列与「锁定排除」重放的期望序列做最长公共子序列：2400/2400、2362/2400、2399/2400、2347/2400，缺的只是空掩码被跳过的 crop。对照组换一种随机拆分，只吻合 485/2400。
  - **训练侧。** 参考图加场景的期望序列有 72066 行，缓存按顺序吻合 71412 行。再加上真实照片训练行 12188，等于 **83600**，与缓存 `y_tr` 的长度和 `v12_training.train_rows` 完全相等。对照组（不排除）只吻合 10315/72816。
  - **总数。** 验证行 2400 + 2362 + 2399 + 2347 + 2242 + 1556 = **13306**，等于 `val_rows`。
- 结论（强证据，但不是逐 stem 证明）：缓存是由「锁定排除」逻辑生成的。训练里没有这 270 张。

### v11（`scripts/train_meas_head.py`）

事实：
- **拆分。** `:94-96`、`:109`、`:149-153` 用 `Random(T.SEED)` 和 `T.split_scene_rows`，顺序与 `validation_images` 完全相同，所以验证组就是这 270 张。基础头 `weights/shape` 由 `api.train`（`scripts/v2_jobs.sh:25-26`）用同一套拆分训练。
- **交集。** 训练与验证的场景交集为 0。
- **缓存核对。** `.tmp/optB-features.npz` 的验证侧标签序列吻合 1600/1600、1587/1600、1451/1451、1577/1600。

### 附注：不算泄漏，但会让验证数字偏乐观

事实：
- **挑训练轮次用了这 270 张。** v12 和 v11 的分类头都按验证集准确率挑最佳训练轮次：v12 见 `scripts/train_v12_head.py:144-169`、`:437`、`:448`；v11 见 `api/train.py:502-524`、`scripts/train_meas_head.py:253`。这个验证集包含 270 张里的 crop。
- **选阈值也用了这 120 张。** v12 在 `tune_v12_pipeline.py`，v11 在 `tune_pipeline_val.py`。

---

## 5. 阈值是在哪批图上选的

事实：
- **在哪批图上搜。** chosen 的阈值和碎片保护参数就是在这 120 张的 records 上搜出来的（`scripts/tune_v12_pipeline.py:291-329`）。
- **搜索空间**（`:295-301`）：
  - 5 种碎片保护（只用 `frag_variants[:5]`，第 6 种 `small0.30` 只做了消融，没有参与选择）；
  - reject 4 档 × prob 9 档 × margin 3 档 × small 档位（prob ≤ 0.95 时 5 档，prob = 0.96 时 4 档）；
  - 每种碎片保护 528 组，**共 2640 组**。
- **选择条件**（`:314-321`）：
  - m41 和 m23 的散开组精确率都 ≥ 0.90，拥挤组都 ≥ **0.86**（`:291` 的注释写的是 85.5%）；
  - Blender 散开和拥挤的 m23 top1 不低于「none」减 0.004。拥挤下限为 0.6815 − 0.004 = 0.6775。
- **对照对象。** 这条「top1 不降」是**和 v12 自己的 none 比**，不是和 v11 比。
- **打分**（`:324-327`）：先看是否达标，再比 m41 conf_recall + 0.3 × m23 conf_recall − 0.0002 × Blender 拥挤 wrong_all。
- **选中结果。** reject 0.22，prob 0.96，margin 0.02，small 0.97，碎片保护选 `unc_0.60_rej_0.40_ring`，meets = true。

最低的几组离 85% 有多远：

| 口径 · 组 | 有把握 对 / 总 | 精确率 | 余量 | 有把握总数不变，再错几块跌破 85% | 多出几个错误的有把握检出就跌破 | 95% 区间 |
|---|---|---|---|---|---|---|
| m23 · three.js 拥挤（最低） | 178 / 206 | 86.41% | 1.41 个百分点 | 3 块（175/206 = 84.95%） | 4 个（178/210 = 84.76%） | 81.1%–90.4% |
| m41 · three.js 拥挤 | 330 / 382 | 86.39% | 1.39 个百分点 | 6 块（324/382 = 84.82%） | 7 个（330/389 = 84.83%） | 82.6%–89.5% |
| m23 · Blender 拥挤 | 320 / 369 | 86.72% | 1.72 个百分点 | 7 块（313/369 = 84.82%） | 8 个（320/377 = 84.88%） | — |

结论（事实加推断）：
- 86.4% 是在调参的同一批图上测出来的，2640 组里取了最好的一组，属于偏乐观的数。
- 最低一组只有 206 个有把握样本，95% 区间的下限已经低于 85%。
- 换一批图（比如测试集）后，有把握精确率掉到 85% 以下是完全可能的。这是推测，需要在测试集上实测。

---

## 6. 验收标准现状

> 本节的「验收」指 `docs/prompts/recogniser-v12-coverage-floor.md:21-28`。

提示词自身前后矛盾：
- 标题写「全部用同一批固定验证集」（`:21`）；
- 但 83.9% / 70.4% / 1173 都来自测试集（`compare-v3.md:5`、`:16`、`:20`）。

按审计提示词的要求，这几条一律记为「尚无同口径数据」。

| # | 验收项 | 现有数字 | 出处 | 是否同口径 | 还缺什么 |
|---|---|---|---|---|---|
| 1 | 需人工补认图纸 ≤ 20 | 0 张（41 类） | `PROGRESS.md:1474-1479`。我按 `library-impact.md` 的 63 行清单与 `catalog/classes-41.json` 复算，也是 0 | 同口径（与 library-impact 一样按模具覆盖推算，不是识别实测） | 无。注意它只说明模具在清单里，不代表能认对 |
| 2 | 第一猜不低于 v11（83.9% / 70.4%） | 仅有验证集：Blender 散开 0.8374（510/609），拥挤 0.6804（628/923） | `val-ablation.json` → `chosen.metrics.m23.groups` | **尚无同口径数据** | v12 在 Blender 测试集上跑 `run_eval`，或者 v11 在 120 张上重算（第 3 节） |
| 3 | 新增类别单列第一猜和有把握精确率 | 没有逐类数字。只能由 m41 减 m23 推出 18 类合计（推算）：Blender 拥挤 top1 439/592 = 74.2%，精确率 288/322 = 89.4%；Blender 散开 417/477 = 87.4%，96.5%；three.js 拥挤 337/624 = 54.0%，86.4%；three.js 散开 323/480 = 67.3%，94.4% | `val-ablation.json` → `chosen.metrics.m41/m23.groups.*` | **尚无同口径数据**（只有验证集，而且是合计） | 逐类、测试集上的数字 |
| 4 | Blender 拥挤错误入库 ≤ 1173 | 仅有验证集：m23 470（30 张），m41 791 | `val-ablation.json` → `chosen.metrics.m23.groups["synth-bl/train-crowded"].wrong_all` | **尚无同口径数据** | 测试集 50 张的 `wrong_inventory_all`。另外 **1173 不是 8273 默认识别器的数字**，见表后 |
| 5 | 四组有把握精确率都 ≥ 85% | 验证集最低 86.41%（m23）/ 86.39%（m41） | `val-ablation.json` → `chosen.metrics.*.min_group_prec` | 用的是验证集，符合提示词标题，但阈值是在同一批图上选的，偏乐观（第 5 节） | 在测试集或另一批没参与调参的图上实测 |
| 6 | det_recall 相对旧默认下降 ≤ 1 个百分点 | `val-ablation.json` 里没有这个字段。由 matched / targets 推得 0.8983 / 0.8269 / 0.9199 / 0.8183，与 `5_merge_only` 相同 | 推算 | **尚无同口径数据**（没有旧默认对照，而且只有验证集） | 测试集上 v4 和旧默认的 `detection_recall` |
| 7 | wrong_conf 不上升 | 只有 v12 内部对比：m23 合计 chosen 117，none 154 | `val-ablation.json` → `chosen.metrics.m23.wrong_conf`、`ablations[0].result.m23.wrong_conf` | **尚无同口径数据**（没有旧默认对照） | 测试集上 v4 和旧默认的 `wrong_inventory_confident` |
| 8 | 地板：IMG_7619 / 7621 可批量地板框 0 / 0，总数减半，积木框保留 ≥ 95% | 无 | `PROGRESS.md:1483-1487`：第 4 步在等训练照片 | **尚无同口径数据** | 第 4 步和第 5 步完成后用 `eval/replay_batch_photo.mjs` 实测 |
| 9 | 速度：每张 ≤ 60 秒，中位数倍率 ≤ 1.25 | 无 | PROGRESS v12 一节（`:1443-1488`）没有测速 | **尚无同口径数据** | 六张照片的单进程测速 |
| 10 | 测试：`make test`、`eval/test_*.py`、`tsc` | 无 | PROGRESS v12 一节没有测试记录 | **尚无同口径数据** | 交付前完整跑一遍 |

### 关于「1173（旧默认）」

事实：
- **1173 是谁的数。** 它来自 `eval/results/20261128-142810-bl-new.json` 和 `-183152-bl-pipe.json`：`weights = weights/shape` 或 `weights/shape-pipethr`，2048 px，Blender 拥挤 `wrong_inventory_all = 1173`。这是 v11 的起点，不是 8273 正在用的默认识别器。
- **8273 默认是谁。** 8273 默认读 `api/artifacts`（`api/shape.py:22`）。它的 `config.json` 和 `head.pkl` 与 `weights/shape-baseline` 完全相同（SHA `0c69dc203d25` / `780c958bac49`）。
- **8273 默认的数字。** `weights/shape-baseline` 对应 `-194607-bl-proto.json`：1024 px，23 类口径，wrong_all **891**，det_recall 0.7939，wrong_conf 44。
- **影响。** 「不高于旧默认」和「det_recall 相对旧默认」到底指哪份权重、哪个长边上限，提示词需要写死。

### 其他会误导读数的地方（事实）

- **v4 配置里有一份旧数字。** `weights/recog-v4/config.json` 的 `thresholds.validation` 是从 v3 原样带过来的：散开 420/454、拥挤 436/512、召回 0.2397。v12 训练脚本整块拷贝了 thresholds（`scripts/train_v12_head.py:494`），调参脚本只追加了 `validation_v12`（`tune_v12_pipeline.py:342`）。读 v4 配置时只能看 `thresholds.validation_v12`。
- **注释和代码不一致。** 注释写拥挤精确率门槛是 85.5%（`tune_v12_pipeline.py:291`），代码里是 0.86（`:316`、`:318`）。

---

## 7. 给识别 agent 的补充要求（可以直接贴进任务提示词）

```text
v12 交付时必须补齐下面的对比。所有数字都要配对报告，并附结果 JSON 路径：
1. 测试集（主判据）：data/synth-bl 和 data/synth 的 test-spread / test-crowded，各用 eval/run_eval.py --max-side 2048 --classes catalog/classes-23.json 跑 weights/recog-v4（最终配置）。
   v11 直接用现有的 eval/results/20261128-181736-bl-v3.json 和 -184019-tj-v3.json；
   旧默认按 8273 的实际配置（api/artifacts = weights/shape-baseline）跑，同样用 2048 px，另外注明 1173 来自 weights/shape。
   每组报 shape_top1_matched（附 hits/matched）、detection_recall、wrong_inventory_all、confident_precision（附对/总）、wrong_inventory_confident。
2. 41 类口径单列：同一批测试图，用 --classes catalog/classes-41.json 跑 recog-v4。
   18 个新增类别逐类报第一猜和有把握精确率，附样本数。
3. 验证集同口径（辅助判据）：scripts/ablate_val.py ablate --per-set 30 --max-side 2048 --extra-weights weights/recog-v3,weights/recog-v4 --only w:weights/recog-v3,w:weights/recog-v4，
   在同一批 120 张、同一批已匹配目标上报四组 top1 / wrong_all / conf_prec / det_recall。
   recog-v4 这一项要与 val-ablation.json 的 chosen 对照，说明模拟的碎片判定和线上实际判定差了多少。
4. 明确写出：阈值和碎片保护是在这 120 张上选的。精确率达标与否以测试集为准。
   最低一组要报有把握样本数，和「再错几块就跌破 85%」。
5. 拥挤组第一猜 v12 对 v11，要按同一批已匹配目标逐件配对（对→错、错→对各多少），不要只比百分比。
6. 如果最终候选是 18274 上的 foreground_service 配置（含 nonbrick），上述测试集指标还要用这个完整配置再报一遍。run_eval 只覆盖分割和形状头。
7. 读 weights/recog-v4/config.json 时只用 thresholds.validation_v12。thresholds.validation 是 v3 留下的旧数，交付前删掉或改名。
```

**预计耗时**（推测，按 v11 的记录估算）：
- `bl-v3` 跑了约 28 分钟（结果时间戳 17:49:06，日志 18:17:36；两组逐图秒数合计 1654 秒）；
- `tj-v3` 两组逐图秒数合计 3060 秒，约 51 分钟（与 bl 并行跑）；
- recog-v4 的 23 类和 41 类各跑一遍 Blender 加 three.js，串行约 2.5–3 小时；
- 第 3 项约 10–15 分钟；
- 都会占用 MPS，需要和识别 agent 错开时间。

---

## 附：关键文件指纹

开始时（审计开始时记录）和结束时（写完报告后复查）各记一次，格式为「修改时间 / SHA-256 前 12 位」。

| 文件 | 开始时 | 结束时 |
|---|---|---|
| `docs/prompts/recogniser-v12-coverage-floor.md` | 11-28 23:50:04 / c8da18a3156b | 未变化 |
| `PROGRESS.md` | 11-29 16:01:59 / 8ff4c24f0dbb | 未变化 |
| `evidence/recog-v3/compare-v3.md` | 11-28 19:46:29 / d0f9ac9f9fed | 未变化 |
| `evidence/recog-v3/ablate-val.md` | 11-28 18:04:44 / a46bb73e1971 | 未变化 |
| `evidence/recog-v3/previous-thresholds-val.json` | 11-28 19:14:32 / f991b10bee98 | 未变化 |
| `evidence/recog-v4/val-ablation.json` | 11-29 01:49:17 / 2caab8583082 | 未变化 |
| `eval/run_eval.py` | 11-28 13:47:10 / 082aac4ae52b | 未变化 |
| `eval/tune_pipeline_val.py` | 11-28 17:40:55 / fd8859967079 | 未变化 |
| `scripts/ablate_val.py` | 11-28 17:14:21 / 321453ba0640 | 未变化 |
| `scripts/tune_v12_pipeline.py` | 11-29 01:28:02 / cdab1ded67c7 | 未变化 |
| `scripts/train_v12_head.py` | 11-29 01:27:48 / 739ebe82a2b3 | 未变化 |
| `scripts/train_meas_head.py` | 11-28 14:28:44 / 470aef6d2c67 | 未变化 |
| `api/train.py` | 11-28 00:46:03 / 8196ac7c4a54 | 未变化 |
| `api/shape.py`（v12 未提交改动） | 11-29 01:26:59 / 6e73070dc1f4 | 未变化 |
| `api/measure.py`（v12 未提交改动） | 11-29 00:30:01 / 06f1c66c8b22 | 未变化 |
| `weights/recog-v3/config.json` | 11-28 17:47:32 / 88e6a19d522e | 未变化 |
| `weights/recog-v4/config.json` | 11-29 01:49:17 / 6f1ec355c450 | 未变化 |
| `catalog/classes-41.json` | 11-29 00:27:12 / 20e5d02b6136 | 未变化 |
| `.tmp/v12-41cls-features.npz` | 11-29 01:11:07 / e020f130b7ff | 未变化 |
| `eval/results/20261128-181736-bl-v3.json` | 11-28 18:17:36 / 8035314f83d6 | 未变化 |
| `evidence/recog-v3/library-impact.md` | 11-28 19:07:45 / 374c54e9535b | 未变化 |

复查结果：写完报告后逐个重算，21 个文件的修改时间和 SHA 全部与开始时一致，审计期间识别 agent 没有改动这些文件。`git status` 与开始时相比只多了本报告（在未跟踪的 `docs/reviews/` 目录下）。复查时 5273、8273、8274 在监听，18274 没有在监听；本轮没有启动或停止任何服务。

