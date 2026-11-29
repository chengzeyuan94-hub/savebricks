# R1 远程识别：一个前端，两种识别后端（本机 / lego-moc）

> 来源：2026-11-29 试用平台发布版（StepX 分享链接，`ide-asset.stepaos.com/sites/p_2b5ffef98103f27f/v4.0.0/savebrick/v2/`）和平台方《识别服务切换汇报》。产品要同时支持两种识别后端：
> - **A. 本机后端**：家里的 Mac 运行本仓库 `api/`，网页从外网远程连过来。
> - **B. 云端后端**：平台云函数 `2b5ffef98103-lego-proxy` 代理 lego-moc 的 skill 接口（`https://lego.groundrl.com/skill/v1/scans`、`/tasks/{id}`）。
>
> 本文分三部分，分别交给平台（网页端）agent、识别 agent、UI agent。三部分共用第 1 节的接口约定，可以同时开工。

## 0. 试用时发现的问题（2026-11-29 实测）

| # | 现象 | 原因 | 严重度 |
|---|---|---|---|
| 1 | 三张示例照片点了都报英文错误 "This exact photo was already scanned for this ID…" | 全站共用一个 lego-moc 用户 ID，第三方拒绝重复照片。每张示例照片只有第一次能用 | 高 |
| 2 | 新照片等满 8 分钟后显示"识别太久了"，但约 12 分钟时第三方其实完成了（143 个检测，41 个有把握），结果丢了 | GPU 冷启动时 `starting_gpu` 持续了约 12 分钟；前端 480 秒硬超时，并且不保存 task_id | 高 |
| 3 | 超时或报错后点"重试"或"再试一次"，会把同一张照片再传一次 | 第三方会把它当重复照片拒绝，所以重试永远失败 | 高 |
| 4 | 全站每天最多识别 60 张照片 | lego-moc 限制每个用户 ID 每天 60 张；每个网络地址每天最多新建 5 个 ID，云函数出口地址固定，无法按用户拆分 | 高 |
| 5 | 隐私页和拍照同意弹层仍写"识别完立即删除，服务器不会保存" | 对 lego-moc 不成立：它按用户 ID 保存库存、裁剪图和照片指纹 | 高（合规） |
| 6 | 线上前端是 v10-U3（1b0f0c7），缺 U4–U6：地板框不进批量、演示模式提示、"电脑正在忙"、断连地址等 | 平台在旧代码包上改了 `web/src/api.ts`，没有合回本仓库 | 中 |
| 7 | 等待页只显示秒数，看不到"排队 / 启动服务器 / 识别 219/402"这些进度 | 代理已经返回 `status`、`queue_ahead`、`eta_s`、`progress`，但前端没有用 | 中 |
| 8 | 检测框都是矩形（polygon 由 bbox 生成） | lego-moc 只给 bbox。照片对比检查会把框里的地板算进去，批量核对会变少，找件高亮也偏大 | 低，记录即可 |

## 1. 共用接口约定（两种后端都要实现）

直接沿用平台云函数现在的约定，只补充字段：

```
POST  {base}            multipart: image, width, height, [sha256]
  → 200 { "task_id": "...", "backend": "local" | "lego", "cached": false }
  → 200 { "task_id": "...", "cached": true }            # 同一张照片已识别过，直接可取结果
GET   {base}?task_id=…&width=…&height=…
  → { "status": "queued" | "starting" | "segmenting" | "recognizing" | "rendering",
      "queue_ahead": 0, "eta_s": 120, "progress": { "done": 219, "total": 402 } | null }
  → { "status": "done", "recognition": Recognition }    # Recognition 与 api/server.py /recognize 的返回相同
  → { "status": "failed", "error": "中文说明", "code": "duplicate|quota|bad_image|upstream|..." }
GET   {base}/health → { "ok": true, "backend": "...", "warm": true|false, "eta_s": 0 }
```

- `Recognition.version` 写明后端（如 `lego-moc-2.1`、`savebrick-local-<git短哈希>`），前端据此显示隐私说明和等待文案。
- 错误信息一律是给家长看的中文，英文原文只放在 `detail`。
- 同一照片（按 sha256）再次提交时返回原任务或缓存结果，**不再报错**。

## 2. 平台（网页端）agent：云函数改成识别网关

1. **按照片指纹缓存结果。** 新建表 `recognition_cache(sha256, backend, task_id, status, recognition, created_at)`。POST 先查：有完成的结果就返回 `cached: true`；有进行中的任务就返回原 task_id。这样能修好问题 1 和 3：示例照片永远可用，重试也不会被拒。
2. **后端路由。** 配置项 `RECOGNITION_BACKENDS="local,lego"`（按顺序尝试）和 `LOCAL_BACKEND_URL`、`LOCAL_BACKEND_TOKEN`（都放在云函数密钥里，前端拿不到）。提交前先调本机后端的 `/health`，2 秒内不通就走 lego。任务记下用了哪个后端，后续轮询发到同一个后端。
3. **用量。** 记录每天发给 lego 的照片数。达到 50 张后只走本机后端；本机也不通时，返回 `code: "quota"` 和中文说明"今天的免费识别次数用完了，明天再试，或打开家里的识别电脑"。
4. **状态透传。** 把 lego 的 `starting_gpu` 映射成 `starting`，原样透传 `queue_ahead`、`eta_s`、`progress`。
5. **把平台代码放回本仓库。** 把 `supabase/functions/lego-proxy/index.ts`、迁移文件、平台构建脚本（`VITE_*` 注入方式）复制到本仓库的 `deploy/stepx/`，写 README 说明如何发布。不要提交 anon key 以外的任何密钥。
6. 验收：示例照片 01–03 连续点三次都能出结果（第二次起秒出）；同一张新照片超时后重试不报错；在 `RECOGNITION_BACKENDS=lego` 和 `local,lego` 两种配置下都跑通一次；云函数日志里看不到第三方用户 ID 和本机 token。

## 3. 识别 agent：本机后端提供远程任务接口

1. 新增独立入口 `api/remote_service.py`（例如端口 8274），复用 `api.server` 的模型加载和识别函数，**不修改 `api/server.py`，不重启 8273**。
2. 按第 1 节实现 `POST /v1/tasks`、`GET /v1/tasks/{id}`、`GET /v1/health`：单工作线程排队，任务结果在内存保留 30 分钟，同一 sha256 返回原任务。上传限制 12 MB，且必须带 `Authorization: Bearer <LOCAL_BACKEND_TOKEN>`。
3. **外网访问。** 写 `scripts/remote-tunnel.sh`，用 Cloudflare Tunnel（`cloudflared tunnel --url http://127.0.0.1:8274`，有固定域名时用命名隧道）。脚本打印 HTTPS 地址，后面把这个地址填进云函数的 `LOCAL_BACKEND_URL`。网页在 HTTPS 下，不能直连 `http://192.168.x.x`。
4. 每次识别把耗时和阶段（排队、分割、分类）写进日志；`/health` 报告是否已预热（模型是否已加载）。
5. 验收：在另一台网络（手机热点）上用 curl 带 token 跑通一张照片；不带 token 返回 401；同一张照片提交两次只识别一次；返回的 `Recognition` 与 8273 `/recognize` 对同一张照片的结果逐字段一致（`version` 和新增字段除外）。测试命令照旧：`source env.sh && make test`、`python -m unittest eval.test_*`。

## 4. UI agent：前端接异步任务和两种后端

在本仓库 `main`（含 U4–U6）上做，不在平台的旧代码包上改。

1. **识别客户端。** 把平台改过的 `recognize()` 合进 `web/src/api.ts`：提交拿到 task_id 后每 4 秒轮询。由构建变量决定连哪里：`VITE_RECOGNITION=gateway`（平台云函数，`VITE_GATEWAY_URL` + `VITE_GATEWAY_KEY`）或 `direct`（现在的 8273 同步接口，局域网开发用）。两种模式在 Vitest 里都要有用例。
2. **不再硬超时丢结果。** task_id 和照片指纹存进 IndexedDB；离开识别页、锁屏或刷新后回来，继续轮询同一个任务。只要后端还在返回进度，就不判超时。连续 3 分钟没有任何响应，才显示"连不上"。"重试"先继续查原任务，不重新上传。
3. **等待页显示真实进度。** 根据 `status` 显示："排队中，前面还有 N 张"、"正在启动识别服务器，第一次大约要 2–3 分钟"、"正在识别 219/402"。有 `eta_s` 时显示预计剩余时间，并告诉家长"可以先去做别的，回来结果还在"。
4. **隐私文案跟着后端走。** `version` 以 `lego-moc` 开头时，同意弹层和隐私页要写清楚：照片会发到第三方识别服务 lego.groundrl.com，对方会保存识别记录，不承诺删除。本机后端保留现在的文案。拍照同意要在家长看到准确说明之后才给。
5. **错误码对应中文提示。** `quota`、`duplicate`、`bad_image`、`upstream` 各给一句中文说明和下一步按钮。不再把英文原文直接显示给用户。
6. **矩形框兼容。** 检测框只有 4 个点并且和 bbox 完全重合时，照片对比检查改为只取框中心 60% 的区域。报告这一改动对家庭回放（IMG_7619/7621 地板框仍为 0）和小红书回放的影响。
7. 验收：用录制好的 lego 代理回包（`.tmp/stepx/task-done.json` 复制一份去掉无关字段，放进 `evidence/remote/`）和模拟的冷启动序列（`starting` 持续 10 分钟后 `done`）回放。Chromium 和 WebKit 375×667 下都要满足：不丢结果；中途刷新后能续上；重试不重新上传；隐私文案正确。`make test`、前端 Vitest、两套 `tsc`、`pnpm build:web` 全部通过。

## 5. 约束

- 5273 / 8273 一直运行，不要停；测试用其他端口。
- 第三方用户 ID、本机 token、隧道地址都不写进仓库和证据文件。
- 每部分完成后在 PROGRESS.md 追加一节「PROGRESS R1 — 远程识别（平台 / 识别 / UI）」，不提交 Git，由复审方统一提交。
