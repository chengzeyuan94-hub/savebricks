# Goal：一晚上把积木识别从"合成图能用"推进到"真实照片可测、可比"

## 一句话目标
到早上，`~/Developer/savebrick` 里有：一套 Blender 真实感合成图生成器和用它渲染的训练/测试集；接入两套公开实拍数据；识别全链路放开到 2048 像素；只针对 23 种矩形砖和板重新训练的识别器；以及一张把"原型识别器"和"新识别器"放在同一批测试集上比较的成绩表。所有数字都来自你实际跑过的结果。

我在睡觉，没人回答问题。自己做合理的决定，每个决定和理由写进 `PROGRESS.md`，然后继续。只有"硬性限制"里的情况才停下。

## 背景（读这些，不要重新调查）
- 项目是「拯救零碎积木 Save_Brick」：拍一张摊开的零散积木照片 → 识别零件 → 推荐能拼的图纸 → 分步搭建，并在照片上指出零件位置。
- `~/Developer/savebrick` 是原型「拼啥」代码快照（原仓库提交 `fb33787`）的完整拷贝，已装好 `node_modules`，`weights/`（约 2.7 GB，含 SAM 2.1、DINOv2-base、训练好的形状头）和 `data/synth/`（原型的 three.js 合成图）是从原仓库克隆过来的。还没有 git 提交。
- 先读：`README.md`、`REPORT.md`、`PROGRESS.md`、`docs/SPEC.md`、`render/synth/README.md`、`api/train.py`、`api/shape.py`、`api/segment.py`、`eval/run_eval.py`。
- 识别链路：`api/segment.py`（SAM 2.1 Hiera Small 切块分割）→ `api/shape.py`（DINOv2-base 特征 + MLP 头 + 几何校验 + "不确定/其他"判定）→ `api/colour.py`（Lab 色彩匹配）；`api/server.py` 对外只有 `/health` 和 `/recognize`。
- 原型的问题（已测）：
  - 合成测试集 test-spread：检出召回 87.2%，形状 top-1 51.3%、top-3 81.6%，颜色 88.1%，不确定占比 88.7%，有把握结果的准确率 89.9%。test-crowded 更差（`eval/results/20261127-044419.json`）。
  - 真实照片 01：检出 508 处，只有 19 处有把握。
  - 原因判断：合成图和实拍差距大（three.js 光栅渲染、程序纹理背景）；全链路被限制在长边 1024 像素（`web/src/api.ts` 的 `prepareImage` maxSide=1024，合成图也是 1024），一颗凸点中位数只有约 19 像素；51 种零件一起分类。

## 今晚的五件事（已经决定，不要重新讨论）
1. **Blender 真实感渲染**：Cycles + 刚体物理掉落，零件自然散落、互相遮挡，有软阴影和反光。
2. **真实背景和光照**：CC0 的真实照片材质（Poly Haven，备选 ambientCG）和 CC0 HDRI 室内光照。
3. **分辨率**：合成图和识别链路长边都到 2048。
4. **公开实拍数据**：格但斯克工业大学数据集（CC BY 4.0）。
5. **种类收窄**：只认下面 23 种矩形砖和板，其余全部归为"其他"。

23 种（LDraw 编号）：
- 薄板：3024 1×1、3023 1×2、3623 1×3、3710 1×4、3666 1×6、3460 1×8、3022 2×2、3021 2×3、3020 2×4、3795 2×6、3034 2×8、3031 4×4、3032 4×6
- 砖：3005 1×1、3004 1×2、3622 1×3、3010 1×4、3009 1×6、3008 1×8、3003 2×2、3002 2×3、3001 2×4、2456 2×6

## 环境
- Apple M1 Ultra，64 GB 内存，macOS。磁盘剩余约 76 GB：本项目今晚新增不超过 35 GB，磁盘剩余任何时候不得低于 25 GB。大目录拷贝用 APFS 克隆（`cp -c` / `cp -cR`）。
- Blender 5.2.1：`~/Applications/Blender-5.2.1.app/Contents/MacOS/Blender`，无界面运行：`Blender --background --factory-startup --python <脚本> -- <参数>`。用 Metal GPU 渲染。
- 每个 shell 先 `source env.sh`（把缓存放进项目）。Python 用项目的 uv 环境（`uv add` 加依赖），Node 用根 `package.json`（pnpm）。系统 pnpm/corepack 可能报错：按原型 README/Makefile 的办法用项目内的 pnpm store 绕过。
- 端口：网页 5273，识别服务 8273。5173 属于别的项目，不要碰。

## 硬性限制
- 只在 `~/Developer/savebrick` 里创建和修改文件（不写 /tmp、~/.cache）。
- 只读、不改：`~/Developer/pinsha`、`~/Developer/pinsha-handoff`、`env.sh` 里 `LDRAW_SRC`（LDraw 官方库）和 `SHADOW_SRC`（LDCad Shadow）指向的目录。
- **净室规则**：不读 `~/Developer/REA/research/studio/` 下的 `decompiled`、`export`、`engine`、`scripts`、`report`、`samples`、`evidence`、`SPEC-export-engine.md`，不用任何 BrickLink Studio 文件。不从 `refs/ldraw-nova` 拷代码（AGPL），也不用它生成的任何模型文件。
- 不用付费服务、不用 API 密钥、不把任何图片上传到任何地方。下载公开数据和 CC0 素材可以。
- 需要密码或 sudo 的事：跳过、记录、换办法。
- 本地 `git commit`，不要 push。第一步先把现状提交为"import baseline fb33787"。
- 不改界面，不改 `/recognize` 的接口格式（字段可以增加，不能删改）。
- 你启动的所有服务和后台进程，结束前全部停掉。

## 里程碑（按顺序做，每个做完提交一次）

### M0 起步
- `source env.sh && make test`，80 项单元测试要全过；记录实际可用的命令。
- 提交 baseline。`date` 记录开始时间到 `PROGRESS.md`。

### M1 Blender 生成器 `render/blender/`
输出格式必须和现有 three.js 合成集**完全一致**，这样 `api/train.py` 和 `eval/run_eval.py` 不用改就能读（先读 `render/synth/generate.ts`、`scene.ts`、`layout.ts`、`split.ts`，以及 `data/synth/test-spread/set.json` 和一个 `meta/*.json`）：
- `data/synth-bl/<集>/img/<n:06d>.jpg`、`inst/<n:06d>.png`（RGB 编码实例号 = R + 256G + 65536B，0 = 背景，逐像素精确、无抗锯齿、与 jpg 对齐）、`meta/<n:06d>.json`（至少包含现有的全部字段：width、height、seed、subset、background、light、camera、jpeg_q、blur、instances[{id, part, colour, pose, visible_px, full_px, visible_frac, bbox}]）、`set.json`（同样结构，generator 字段写 Blender 流水线）。干扰件用和现有集合相同的 `other:<ldraw 编号>` 命名。`pose` ∈ up/down/side，由模拟结束时凸点轴和竖直方向的夹角算出。
- 四个集合 train-spread、train-crowded、test-spread、test-crowded，种子区间和"训练/测试互不重叠"的规则沿用 `render/synth/split.ts`：背景、HDRI、颜色、灯光区间在训练和测试之间不重叠。
- 几何：复用现有网格包（`web/public/meshes/*.bin` 是 51 种目录零件，`render/synth/distractors/*.bin` 是 37 种干扰件，格式见 `tools/ldraw/build_catalog.py` 的 `pack_mesh`）。LDraw 是 -Y 朝上，1 LDU = 0.4 mm；选一个让刚体模拟表现正常的统一米制比例。颜色来自 `catalog/colours.json` 和 `ldraw/LDConfig.ldr`，按 three.js 生成器的逐零件配色逻辑采样。场景里仍然放全部 51 种零件加干扰件（不是只放 23 种）：训练时再把 23 种以外的零件当"其他"。
- 真实感：
  1. 物理：刚体掉落，凸包碰撞体，随机朝向从空中落下，模拟 100–200 帧后取最后一帧。spread 散开、少重叠；crowded 区域更小、会真的叠压遮挡。每张件数参考现有 meta（spread 约 30–130，crowded 更多）。
  2. 渲染：Cycles + Metal GPU + OpenImageDenoise，采样数以每张约 20 秒以内为目标。ABS 塑料材质：Principled BSDF，粗糙度 0.15–0.45 随机，加小半径 Bevel 节点做圆角高光，每块零件颜色和粗糙度有轻微抖动。
  3. 背景：至少 12 种真实材质（木桌面、复合地板/瓷砖、地毯、毛巾/布料、纸/纸板、塑料收纳盒），用 albedo + roughness + normal 贴图。光照：至少 8 个室内/窗光 HDRI，可加一个随机色温的面光源当吸顶灯。素材放 `render/blender/assets/`（加进 .gitignore），写 `render/blender/assets/MANIFEST.json` 记录每个素材的来源网址、作者、许可，并在 `NOTICE.md` 加一行 CC0 说明。训练和测试使用不同的素材。
  4. 相机：模拟手机。长边 2048，多数 4:3 横拍，部分 3:4 竖拍和 16:9；水平视角约 60–75°；偏离正俯视 0–35°；距离按"每颗凸点的像素数"（凸点间距 20 LDU = 8 mm）中位数约 40、范围约 18–80 来定，写进 `meta.camera.px_per_stud`。
  5. 后处理（项目 .venv 里用 numpy/Pillow/opencv）：传感器噪点、轻微模糊、暗角、白平衡抖动、JPEG 质量 65–95，思路同 three.js 生成器，数值写进 meta。
  6. 实例图：用 Cycles 的物体索引通道（或等价方式）无损输出。`full_px` 是每块零件不被遮挡时的投影面积：用场景相机把该物体的三角形投影到图像上光栅化计算（numpy/cv2），不要逐个单独渲染。`visible_px` 从实例图统计，bbox 为可见部分的外框，和现有 meta 一致。

### M2 样张关口（不过关不批量渲染）
- 先渲 12 张 train-spread、12 张 test-spread、8 张 train-crowded、8 张 test-crowded。
- 证据放 `evidence/synth-bl/`：全部样张的缩略图总表；4 张图的实例轮廓叠加图；掩码对齐检查（至少 3 张图，逐实例比较"投影掩码"和"渲染掩码"的 IoU，报告最小值和中位数，中位数应 ≥ 0.95）；6 张 three.js 图和 6 张 Blender 图的并排对比；每张的模拟/渲染/后处理耗时和占用 MB；px_per_stud 的中位数/最小/最大；姿态分布。
- 用 `eval/run_eval.py` 的 `load_scene`/`build_gt` 读一张 Blender 测试图，证明格式能被直接使用。
- 自己打开图片看：零件不能穿模、不能悬空、颜色不能明显失真、背景和光照要像手机实拍。不像就先修，再批量。
- 按实测耗时估算批量规模：目标 train-spread 600、train-crowded 600、test-spread 60、test-crowded 50。若按实测速度渲染全部会超过约 3.5 小时，就按比例减少训练集（每个训练集不少于 250 张），测试集数量不减，并记录原因。用多进程把 GPU 用满，但不要并发到显存不足。

### M3 公开实拍数据 `data/real-public/`（gitignored）
可以在批量渲染时并行做。
- 下载两套（格但斯克工业大学 Most Wiedzy 平台，CC BY 4.0，需署名，在 `NOTICE.md` 写明作者、DOI、许可）：
  1. "Tagged images with LEGO bricks"，DOI 10.34808/anq4-rn44，文件 `02 - tagged1.zip` 5.6 GB：2,933 张家庭场景实拍（2448×3264，每张 1–32 块），PASCAL VOC 格式的框。**框只标"这是一块积木"，不区分零件种类。**用途：真实照片上的检测召回测试。
  2. "Images of LEGO bricks"，页面 https://mostwiedzy.pl/pl/open-research-data/images-of-lego-bricks,621102628628263-0，文件 `02 - LEGO_extracted.zip` 1.6 GB：约 7.7 万张单块零件实拍（白色背景），按"Rebrickable 分类/零件编号"分文件夹；同一形状的不同模具编号会合并成一个文件夹（如 `Bricks/3004_3065`）。用途：真实照片上的形状分类训练和测试。
- 下载页的真实下载地址要自己从页面里找；解压后删除 zip。下载失败要记录，不要编造。
- 把文件夹映射到 23 种编号（含合并文件夹里的等价模具，例如 3065 是 3004 的无管版，可视为 1×2 砖）；映射表写进 `data/real-public/MAPPING.json`，并报告每种零件的图片数。不在 23 种里的文件夹作为"其他"的真实负样本。
- 划分训练/测试：尽量按原始照片分组划分（文件名能推出来源的话），避免同一张原图裁出的块同时出现在训练和测试；推不出来就按文件随机划分，并在报告里写明有泄漏风险。测试部分只用于评测，绝不参与训练和调参。

### M4 放开到 2048 像素
- `web/src/api.ts` 的上传上限 1024 → 2048；检查服务端从解码、分割切块（`api/segment.py` 的切块大小和点数）到形状裁剪（`api/shape.py` 的 `prepare_crop`）的每一步，确保没有地方又悄悄缩回 1024。
- 记录同一张图在 1024 和 2048 下的单进程耗时（真实照片 01–03 各一次），以及内存峰值。单张超过 60 秒的话，调切块参数，并写下取舍。
- 改动后 `make test` 仍要全过；`pnpm e2e` 至少在 mock 模式下能跑通。

### M5 只训 23 种
- 新的形状头：23 种之外一律归"其他"。训练数据 = Blender 合成训练集 + 原型的 three.js 合成训练集 + 格但斯克实拍的训练部分；`refs` 参考裁剪沿用 `data/synth/refs`（只取 23 种和"其他"）。
- 优先最小改动：沿用 `api/train.py` 的流程和 DINOv2-base 冻结特征，通过参数或配置选类别和数据来源，不要另起一套。旧权重另存为 `weights/shape-baseline/`，新权重写到 `weights/shape/`，并在 `config.json` 里记录数据来源和类别列表。
- "不确定"和"其他"的阈值只能在训练数据划出的验证集上调，不能看测试集。
- 训练总时长控制在约 2 小时以内。

### M6 评测和对比（今晚最重要的产出）
在下面每个测试集上，分别跑"原型识别器（1024 像素，旧权重）"和"新识别器（2048 像素，新权重）"，指标定义完全沿用 `eval/run_eval.py`，只看 23 种：
1. Blender test-spread / test-crowded
2. 原型 three.js test-spread / test-crowded
3. 格但斯克单块实拍的测试部分：形状 top-1 / top-3、"其他"的误收率、不确定占比、有把握结果的准确率（这一项只测形状分类，不测分割）
4. 格但斯克家庭场景实拍：随机抽 300 张（固定种子），算检出召回和精确率（框 IoU ≥ 0.5，框由分割掩码的外框得到），以及单张耗时
5. `photos/real/` 三张真实照片：没有标准答案，只输出叠加图和"检出数 / 其他 / 不确定 / 有把握"的计数，放 `evidence/real-v2/`

结果写 `eval/results/` 的 JSON，加一份对比表到 `REPORT-v2.md`。

### M7 收尾
- 写 `REPORT-v2.md`（中文）：做了什么、每个里程碑的实测数字、对比表、没达成的目标和实测值、遇到的问题和原因、下一步建议、所有决定（引用 `PROGRESS.md`）。
- 写清楚怎么复现：生成、下载、训练、评测各一条命令。
- `make test` 全过，停掉所有进程，最终提交。

## 时间
大约 8 小时。开始时 `date` 记到 `PROGRESS.md`。约 6.5 小时后不再开新工作，只修问题、跑评测、写报告。如果时间不够，按这个顺序保：M6 的对比表 > M5 > M4 > M3 的检测测试集 > 训练集规模。范围小但真实跑通，比范围大但一半没跑强。

## 诚实要求
- 每个准确率、耗时、数量都要来自你实际跑过的命令，在报告里写出处（文件路径）。
- 没达到的目标直接写实测值。不准为了让数字好看去放宽测试、关口或指标定义，不准用测试集调参。
- 估算的数字必须标明"估算"。
