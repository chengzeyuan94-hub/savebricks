# 拼啥

拍一张散装积木的照片 → 认出每一块零件（形状和颜色分开识别，可以手动改）→ 推荐用这些零件能拼的模型 → 一步一步的 3D 搭建说明，每一步要用的零件会在照片上圈出来。

识别在运行本项目的电脑上完成。手机会把照片发给这台电脑，服务在返回识别结果后释放照片。本工具与乐高集团无关联。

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

在浏览器打开 http://localhost:5273 ，点 **「试试示例照片」**，选第一张「摊在毛巾上」。示例照片也会发给电脑上的识别服务。电脑忙时，一张照片可能需要两分钟。
按 Ctrl+C 同时停止两个服务。

### 在自己的手机上打开

让手机和电脑连同一个 Wi-Fi。首次使用先运行一次 `./dev.sh` 初始化依赖、模型和权重，然后在项目根目录运行：

```bash
source env.sh
pnpm dev:lan
```

用手机浏览器打开终端打印的 `http://<电脑IP>:5273`（选与手机同网段的 Wi-Fi 地址）。首页「试试示例照片」和手机拍的照片都会送到这台电脑的 8273 端口识别。若系统防火墙询问是否允许局域网连接，请允许 Node 和识别服务接收连接。使用主屏幕图标时也要保持电脑上的服务开启。

**添加到主屏幕时，使用上面不带参数的地址。** 如果页面顶部显示「演示模式」，点「切换到真实识别」即可识别下一张照片。如果旧图标每次都打开演示模式，用不带参数的地址重新添加图标。

- Safari 或 Chrome 打开「拍一堆积木」，同意后可拍照，也可从相册选择。取消系统选图会回到引导页。支持的设备会把可解码的 HEIC 转为 JPEG，遇到格式提示时请导出 JPEG 或重拍。
- iPhone 用 Safari 的「共享」菜单选择「添加到主屏幕」，打开「作为网页 App 打开」（如有此选项），再点「添加」。[Apple 操作说明](https://support.apple.com/zh-cn/guide/iphone/iphea86e5236/ios)
- Android 在 Chrome 菜单中选择「添加到主屏幕」或「安装应用」（以设备实际显示为准）。图标是黄色砖砖。局域网 HTTP 地址上的 Android 快捷方式可能仍带浏览器工具栏；Chrome 的自动安装提示和网页屏幕常亮需要 HTTPS。[Chrome 安装条件](https://web.dev/articles/install-criteria)

### 线上版本：让家里的电脑当识别服务器

线上发布的网页通过平台上的识别网关识别照片：家里的电脑在线时优先用它，不在线时改用第三方识别服务 lego.groundrl.com（对方会保存识别记录，网页里有说明）。识别服务开着时，在这台电脑上运行：

```bash
scripts/remote-start.sh
```

脚本会开一个 Cloudflare 临时隧道，并把地址登记到网关，需要先 `brew install cloudflared`。网关的发布方法和配置见 [`deploy/stepx/README.md`](deploy/stepx/README.md)。

## 使用流程

1. 可以先选小玩意、冰箱贴底座或收纳盒，再拍照。已有库存时点「用上次的零件」即可选目标。首页也可直接拍照或试试内置示例。
2. 结果页优先显示目标图纸。需要确认时，按照片裁剪逐块选择；只有确认过或有把握的零件才计入可用库存。
3. 形状、数量和关键色都满足时显示绿色「能拼！」。普通零件发生替色时会提示「会用你手上的颜色」；只缺关键色时显示蓝色「换个颜色就能拼」。小堆先看「马上能拼」的小款，再看较大图纸还要找哪几块。
4. 方案详情 → 开始搭建：每一步一屏，新零件高亮并有落下动画，可以转动查看；点零件缩略图可以在照片上找到这块零件。
5. 完成后可以「再拼一个」（扣掉刚用的零件，或拆掉重来）。

刷新页面后，零件清单、照片和搭建进度都会保留（存在浏览器本地）。

## 测试与评测

开发时可在网址末尾加 `?mock=1` 测试模拟零件，或加 `?mock=real01` 回放第一张示例照片的历史识别结果。两种方式都会跳过识别服务，上传自己的照片也会看到演示数据。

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
| `deploy/stepx/` | 线上版本的识别网关（平台云函数）和发布说明 |
| `scripts/` | 家里电脑上线脚本 `remote-start.sh` 和训练脚本 |

重新生成数据：`python3 tools/ldraw/build_catalog.py`（目录 + 网格包），`npx tsx models/src/build.ts`（固定模型），
`npx tsx tools/build-library.ts`（模型库），`make synth`（合成照片），`make weights`（重新训练分类头）。

署名和许可见 `NOTICE.md`。进度和所有决定见 `PROGRESS.md`，最终报告见 `REPORT.md`。
