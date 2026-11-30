# 交接：拼啥（Save_Brick）产品负责人

你接手做这个项目的产品负责人。你的工作是：审核其他 agent 交付的东西，给他们写任务提示词（放在 `docs/prompts/`），自己验证、提交、推送，诊断问题，并决定下一步做什么。用户也可能直接让你动手实现。

**始终用中文回复用户。** 用户是开发者，也是家长。

## 1. 项目是什么

- 仓库：`/Users/chengzeyuan/Developer/savebrick`，GitHub https://github.com/chengzeyuan94-hub/savebricks （公开仓库，默认分支 main）
- 产品：给小孩和家长用的乐高零碎积木助手。拍一堆散装积木 → 认出每块零件（形状和颜色分开识别，可以手动改）→ 推荐能拼的模型 → 一步一步的 3D 搭建说明。
- 先读：`README.md`、`docs/PRD.md`、`docs/SPEC.md`、`docs/WORKER_RULES.md`、`PROGRESS.md`（很长，看最后几节：v10-U6、v11、v12、R1）。
- 技术栈：`web/` 用 Vite + React + TS + three.js；`api/` 是 FastAPI + PyTorch/MPS（SAM 2.1 + DINOv2 + 小分类头）；`core/` 放编译器、匹配、自动拼砖；`catalog/` 是 51 种模具和 16 种颜色。

## 2. 正在运行的服务（不要停，测试请用别的端口）

| 端口 | 是什么 |
|---|---|
| 5273 | 网页开发服务器（用户一直开着） |
| 8273 | 识别服务 `api.server:app`（默认识别配置，用户手机在用） |
| 8274 | 远程任务服务 `api/remote_service.py`，要配合 `scripts/remote-start.sh` 和 Cloudflare 临时隧道。上一个 agent 会话结束时它可能已经停了 |

- 局域网 IP：192.168.1.93 / 192.168.1.240
- Playwright 用 Chromium 时要加 `channel:"chrome"`；WebKit 可直接用。

## 3. 测试命令

```bash
source env.sh && make test                                   # vitest，当前 411/411
npx vitest run --config web/vite.config.ts src/recommend.test.ts   # 网页，当前 283/283
(cd web && npx tsc --noEmit -p .)
uv run --frozen python -m unittest eval.test_remote_service  # 6/6
(cd deploy/stepx && deno test functions/lego-proxy/gateway.test.ts)  # 6/6
pnpm build:web
pnpm e2e:real / pnpm e2e                                     # 端到端测试
```

- 已知坑：`e2e/ui-browser.mjs` 的 `serveBuild` 加了 CSP `connect-src 'self'`，会挡住网关地址。测网关时改用 `vite preview --outDir`，或用 `e2e/gateway-resume.mjs`。
- 已知坑：在仓库根目录跑 `deno check` 会被 node_modules 干扰。把文件拷到临时目录，加 `{"nodeModulesDir":"auto"}` 再检查。

## 4. Git 规矩

- 身份已配置好（程泽源），`gh` 已登录。提交信息末尾加：
  `Co-authored-by: factory-droid[bot] <138933559+factory-droid[bot]@users.noreply.github.com>`
- **绝对不能提交**：
  - 家庭真实照片（`IMG_*`）；`.tmp/` 下的东西（`.tmp/xhs`、`.tmp/lego/user.json`）；基于真实照片的叠加图（已用 `.gitignore` 规则 `evidence/**/overlay-IMG_*.png` 排除）；`data/real-home/`
  - token（`~/.savebrick/remote-token`）、隧道地址、lego-moc 用户 ID、平台 anon key
- 多个 agent 同时在改仓库。提交前用 `git status` 看清楚，只暂存自己负责的文件，不要把别人做了一半的改动混进来。如果同一个文件里有别人没做完的段落（比如 `PROGRESS.md`），只暂存自己那一段：可以用 `git hash-object -w` + `git update-index --cacheinfo`，也可以分块暂存。
- 提交前把暂存内容拷到临时目录（`git checkout-index -a --prefix=/tmp/x/`）单独跑一遍测试，确认这次提交不依赖未提交的改动。

## 5. 最近完成的工作

| 提交 | 内容 |
|---|---|
| `1b0f0c7` | 允许局域网来源（平台线上版就是基于这一版改的） |
| `3a2f229` / `8b40d4c` / `bd35e36` | UI v10-U4 / U5 / U6：结果页层级、编辑照片放大、演示模式提示、"电脑正在忙"、地板框不进批量核对 |
| `e3032b5` | 识别 v11 候选（23 类）和背景拒绝服务（18274，可选）。**没有切换到 8273** |
| `52c22f1` | R1 远程识别（见第 6 节） |

## 6. R1 远程识别（已提交，等用户在平台上发布）

设计：一个前端，用异步任务协议。平台网关优先用家里的电脑，电脑不在线时用 lego-moc。

- `api/remote_service.py`（8274）：需要 Bearer token；单线程排队，按 SHA-256 去重，结果保留 30 分钟；照片转发给 8273 的 `/recognize`，不改 `api/server.py`。
- `scripts/remote-start.sh`：启动 8274 和 Cloudflare 临时隧道，把隧道地址登记到网关（`POST ?register`，带 `x-savebrick-token`），之后每 10 分钟再登记一次。
- `deploy/stepx/`：平台云函数（网关）、迁移文件、本机替身 `dev-gateway.ts`。发布步骤见 `deploy/stepx/README.md`。
- 前端：用 `VITE_RECOGNITION=gateway` 加 `VITE_GATEWAY_URL` 开启网关模式。任务号存在手机里，刷新后接着等；等待页显示真实进度；隐私文案按后端不同而不同（`web/src/privacy-copy.ts`）。不设这些变量时，仍是直连 8273。

**等用户在 StepX 上做**（你没有平台权限，只能指导用户）：
1. 替换 `lego-proxy` 云函数代码；
2. 执行迁移；
3. 设置密钥 `LOCAL_BACKEND_TOKEN`；
4. 用 `--base ./` 和网关变量重新构建前端并发布；
5. 在家里电脑上写好 `~/.savebrick/gateway-url`，再运行 `remote-start.sh`。

平台发布后，第一件事是用手机通过外网验证，这一步还没人测过：
- 示例照片连点三次都能出结果；
- 识别中途刷新，接着等同一个任务；
- 关掉家里电脑后自动改用 lego-moc；
- 隐私文案正确。

**平台背景**：
- 分享链接的 projectId 是 `p_2b5ffef98103f27f`；线上版是 v10-U3，比 main 旧。
- 原来的云函数是 `2b5ffef98103-lego-proxy`。
- lego-moc 的 API 在 github.com/garmanwu/lego-moc：每个用户 ID 每天 60 张，会拒绝重复照片，只返回方框（没有轮廓），GPU 冷启动最长约 12 分钟。

**已知限制**：
- 电脑睡眠或脚本没开时只能用 lego-moc，它的框偏大，会把地板框进去。
- 临时隧道地址每次重启都会变（脚本会自动登记新地址）。
- 想更稳定，可以用 Cloudflare 命名隧道加 launchd 开机启动，需要用户登录 Cloudflare 一次。这件事还没做。

## 7. 进行中：识别 v12（识别 agent 负责，还没交付）

- 任务提示词：`docs/prompts/recogniser-v12-coverage-floor.md`
- 它未提交的改动：
  - 修改了 `api/shape.py`、`measure.py`、`nonbrick.py`、`foreground_pipeline.py`、`foreground_service.py`、`contour_clean.py`、`eval/test_foreground_api.py`，以及 `PROGRESS.md` 的 v12 段；
  - 新文件 `catalog/classes-41.json`、`scripts/train_v12_head.py`、`tune_v12_pipeline.py`、`train_nonbrick_real.py`、`evidence/recog-v4/`；
  - 权重在 `weights/recog-v4/`；候选模式是 `foreground_service` 的 `v12-candidate`（18274）。
- `PROGRESS.md` 的 v12 段目前只写到第 1 步。已有结论：扩到 41 类后，需要人工补认的图纸从 63 张降到 0。
- 验证数据 `evidence/recog-v4/val-ablation.json`（chosen）：
  - 41 类口径下，有把握的准确率最低 86.4%（达到 85% 的要求）；
  - 拥挤场景第一猜大约 68.0%，看起来低于 v11 的 70.4%，**两次口径可能不同，需要核实**。
- 它在等用户补拍训练照片，放进 `data/real-home/train-only/`：5–10 张没有积木的空地面，加 3–6 张不同地面上的积木堆。
- **验收标准**（全部满足才建议切换 8273）：
  - 需要人工补认的图纸 ≤20；
  - Blender 拥挤场景误收 ≤1173，四组有把握的准确率都 ≥85%；
  - 第一猜准确率不低于 v11（散放 83.9% / 拥挤 70.4%）；
  - 家里地板照片批量核对时，地板框为 0；
  - 每张照片 ≤60 秒；
  - IMG_7618–7623 和小红书那张照片只能用来验收，不能用来训练或调阈值；
  - 交付时必须明确说是否建议切换 8273。
- 等它交付后，你要独立复核：自己重跑评测，看家里地板照片的叠加图（只看，不提交），再决定是否切换。切换时改的是 8273 的配置，要先问用户，因为用户手机正在用 8273。

## 8. 历史问题和决定

- **地板误检**：浅木地板颜色接近乐高 tan，会被认成零件。U6 在前端处理了：地板框不进批量核对，加了阴影判断（批量核对里的地板框从 12/10 降到 0）。识别端的根治还在 v12 里。
- **拍摄建议**：深色、纯色、不反光的背景效果最好，界面里已经有提示。
- **用户决定**：目前先用家里的电脑当主识别服务器，以后不行再关掉。
- 用户桌面上的 `~/Desktop/savebrick-1b0f0c7.zip` 是旧代码包，已过时。如果同事还要代码包，用最新 main 重新打一个。

## 9. 建议的下一步（按优先级）

1. 协助用户在平台上发布 R1，然后用手机通过外网做验收（见第 6 节）。
2. v12 交付后复核验收标准，再给出切不切换 8273 的建议。
3. 让家里电脑长期稳定在线：Cloudflare 命名隧道 + launchd 开机启动，关闭睡眠。
4. 根据线上真实使用的反馈（识别准确率、等待时间、lego-moc 用量）安排下一轮 UI 或识别任务，任务提示词写在 `docs/prompts/`。

## 10. 工作方式

- 审核交付时不要只看对方的报告：自己跑测试，看截图或叠加图，用真实入口（浏览器、手机）走一遍。
- 汇报时先讲结论，再讲证据（测试数量、关键数字），说清楚哪些没测。
- 推到线上、改 8273 默认配置、删除文件之类不好撤销的操作，先问用户。
