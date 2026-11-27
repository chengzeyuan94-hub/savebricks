# 拼啥

拍一张散装积木的照片 → 认出每一块零件（形状和颜色分开识别，可以手动改）→ 推荐用这些零件能拼的模型 → 一步一步的 3D 搭建说明，每一步要用的零件会在照片上圈出来。

所有识别都在本机完成，照片不会上传到任何地方。本工具与乐高集团无关联。

## 需要的环境

- macOS（在 Apple M1 Ultra 上开发和测试），Python 3.12 + [uv](https://docs.astral.sh/uv/)，Node 22 + pnpm
- 第一次启动需要联网：从 huggingface.co 下载识别模型（SAM 2.1 small + DINOv2，约 0.6 GB，存在项目里的 `weights/`）。
  如果 huggingface.co 访问不了，可以先 `export HF_ENDPOINT=https://hf-mirror.com`。
- 端到端测试需要本机装有 Google Chrome。

## 启动

```bash
./dev.sh
```

脚本会自动：安装依赖（`pnpm install`、`uv sync`）、第一次下载模型权重、编译模型库，然后启动

- 识别服务：http://127.0.0.1:8273 （FastAPI + PyTorch/MPS）
- 网页：http://localhost:5273

在浏览器打开 http://localhost:5273 ，先点 **「试试示例照片」**，选第一张「摊在毛巾上」。识别一张照片大约 20–30 秒。
按 Ctrl+C 同时停止两个服务。

## 使用流程

1. 首页：拍照 / 从相册选 / 试试示例照片
2. 识别结果：照片上画出认出的零件；下面是按「零件 + 颜色」分组的清单。不确定的零件排在最前面，点一下候选就能确认；也可以改形状、改颜色、删掉、手动添加。没把握的零件不会被用来推荐。
3. 「看看能拼什么」：分「现在就能拼」「只差几件」两组，缺的零件会写清楚。零件不够时，会用你手上的砖按形状自动生成（小围墙、小塔楼、金字塔、楼梯、小房子框）。
4. 方案详情 → 开始搭建：每一步一屏，新零件高亮并有落下动画，可以转动查看；点零件缩略图可以在照片上找到这块零件。
5. 完成后可以「再拼一个」（扣掉刚用的零件，或拆掉重来）。

刷新页面后，零件清单、照片和搭建进度都会保留（存在浏览器本地）。

## 测试与评测

```bash
make test            # 单元测试：编译器、检查器、匹配、自动拼砖（vitest）
pnpm e2e:real        # 端到端测试：3 张真实照片 + 2 张合成照片，走完整流程（会自动启动两个服务）
pnpm e2e             # 全部端到端测试（含使用假识别数据的界面测试）
make eval            # 识别评测（需要先生成合成数据：make synth）
```

## 目录

| 目录 | 内容 |
|---|---|
| `web/` | 网页（Vite + React + TypeScript + three.js） |
| `core/` | 模型格式、编译成 LDraw、检查器、匹配、自动拼砖（浏览器和 Node 共用） |
| `api/` | 识别服务；`api/artifacts/` 是训练好的小分类头（已提交） |
| `catalog/` | 零件目录（51 种模具）和 16 种颜色 |
| `models/` | 固定模型（`models/fixed/`）和自适应形状（`models/adaptive/`），生成脚本在 `models/src/` |
| `ldraw/` | 用到的 LDraw 零件子集（CC BY 4.0）和 LDCad Shadow 连接数据（CC BY-SA 4.0） |
| `render/` | 零件核对图、模型审阅图、合成训练照片生成器（无头 Chrome + three.js） |
| `tools/` | LDraw 解析、目录和网格打包、模型库编译 |
| `eval/` | 识别评测脚本和结果 |
| `evidence/` | 截图、识别叠加图、渲染图等证据 |

重新生成数据：`python3 tools/ldraw/build_catalog.py`（目录 + 网格包），`npx tsx models/src/build.ts`（固定模型），
`npx tsx tools/build-library.ts`（模型库），`make synth`（合成照片），`make weights`（重新训练分类头）。

署名和许可见 `NOTICE.md`。进度和所有决定见 `PROGRESS.md`，最终报告见 `REPORT.md`。
