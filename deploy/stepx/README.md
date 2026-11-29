# 平台部署：识别网关（StepX / Supabase）

线上版本的识别流程：

```
手机网页 ──POST 照片──▶ 网关（平台云函数 lego-proxy）──▶ ① 家里的电脑（隧道 → 8274 → 8273）
        ◀─GET 任务号─┘                              └──▶ ② lego.groundrl.com（家里电脑不在线时）
```

- **异步任务**：网页拿到任务号后每 4 秒查一次。任务号存在手机里，刷新、切走 App、断网后回来都接着等，不重新上传。
- **同一张照片只算一次**：网关按照片的 SHA-256 缓存结果，重复提交直接返回原任务。
- **家里电脑优先**：网关先用 2.5 秒检查家里电脑是否在线，不在线才用 lego-moc。lego-moc 每天最多用 `LEGO_DAILY_LIMIT` 张（按上海时间算）。lego-moc 拒绝重复照片时，网关会复用它原来的任务。
- **lego-moc 结果的处理**：只保留本项目目录里的 51 种零件，颜色映射到 16 色色板。lego-moc 只返回方框，所以轮廓是矩形；没被它确认的零件都标记为"不确定"。

## 文件

| 文件 | 作用 |
| --- | --- |
| `functions/lego-proxy/index.ts` | 云函数入口（Supabase 表存储） |
| `functions/lego-proxy/gateway.ts` | 网关逻辑（与存储无关，可单测） |
| `functions/lego-proxy/http.ts` | HTTP 接口与 CORS |
| `functions/lego-proxy/catalog.ts` | 零件/颜色表，由 `build-catalog.py` 生成，不要手改 |
| `migrations/20261129000000_recognition_tasks.sql` | 任务表、设置表 |
| `dev-gateway.ts` | 本机替身（内存存储），用于开发和端到端测试 |

## 在平台上发布（每次改了网关或前端都要做）

1. **替换云函数代码**：把 `functions/lego-proxy/` 里的四个 `.ts` 文件放进平台项目的 `supabase/functions/lego-proxy/`，替换原来的文件。函数名沿用平台原来的 `<项目前缀>-lego-proxy`。
2. **执行迁移**：运行 `migrations/20261129000000_recognition_tasks.sql`。它只新建表，可以重复执行。表名不加 schema 前缀。
3. **设置函数密钥**（只放在平台的函数密钥里，不要放进网页）：

   | 密钥 | 值 |
   | --- | --- |
   | `LOCAL_BACKEND_TOKEN` | 家里电脑 `~/.savebrick/remote-token` 的内容 |
   | `RECOGNITION_BACKENDS` | `local,lego`（默认）；只想用家里电脑就填 `local` |
   | `LEGO_DAILY_LIMIT` | 默认 `50`（lego-moc 每个用户 ID 每天 60 张） |
   | `LOCAL_BACKEND_URL` | 可不填。家里电脑启动时会自己登记地址；只有用固定域名时才填 |

4. **构建前端**（在仓库根目录，用最新的 main）：

   ```bash
   VITE_RECOGNITION=gateway \
   VITE_GATEWAY_URL=https://<平台域名>/functions/v1/<项目前缀>-lego-proxy \
   VITE_GATEWAY_KEY=<平台的 anon 公钥> \
   pnpm build:web --base ./
   ```

   把 `web/dist/` 的内容作为新版本发布。anon 公钥本来就会出现在网页里，但不要把它提交进仓库。

5. **检查**：浏览器打开 `<函数地址>?health=1`，应看到 `"backends":["local","lego"]`。家里电脑开着的时候，还应看到 `"local_online":true`。

## 家里的电脑

```bash
./dev.sh                        # 识别服务 8273（已经开着就不用）
echo 'https://<平台域名>/functions/v1/<项目前缀>-lego-proxy' > ~/.savebrick/gateway-url
echo '<anon 公钥>' > ~/.savebrick/gateway-key     # 平台函数要求 apikey 时才需要
scripts/remote-start.sh
```

脚本会启动任务服务（8274）和 Cloudflare 临时隧道，然后把隧道地址登记到网关，之后每 10 分钟再登记一次。看到"已登记到网关，网关能连到这台电脑"就说明上线了。按 Ctrl-C 停止，网关会自动改用 lego-moc。

- 临时隧道（trycloudflare.com）每次启动地址都不同。脚本会自动登记新地址，平台上不需要改任何东西。
- 电脑睡眠时隧道会断，网关会改用 lego-moc。如果要长期当识别服务器，请在"系统设置 → 电池/能源"里关闭自动睡眠。
- 本机开了代理并使用 fake-IP DNS 时，本机可能访问不了刚建好的隧道地址，这不影响外网访问。以网关返回的 `local_online` 为准。

## 隐私

照片走家里电脑时，只在识别期间保存在内存里，结果保留 30 分钟。照片走 lego-moc 时，对方会保存识别记录、零件截图和照片指纹。网页里的说明文字会按这个区别显示（`web/src/privacy-copy.ts`）。

## 本机测试

```bash
cd deploy/stepx && deno test functions/lego-proxy/gateway.test.ts
# 本机替身网关：8275 → 家里电脑（隧道）或 lego-moc
PORT=8275 LOCAL_BACKEND_URL=$(cat ~/.savebrick/tunnel-url) LOCAL_BACKEND_TOKEN_FILE=~/.savebrick/remote-token \
  LEGO_USER_FILE=.tmp/lego/user.json deno run --allow-net --allow-env --allow-read --allow-write=.tmp/lego deploy/stepx/dev-gateway.ts
# 网关版前端 + 刷新续传的端到端测试
VITE_RECOGNITION=gateway VITE_GATEWAY_URL=http://127.0.0.1:8275 npx vite build --config web/vite.config.ts --outDir /tmp/sb-gw
npx vite preview --config web/vite.config.ts --outDir /tmp/sb-gw --port 5298 &
node e2e/gateway-resume.mjs http://127.0.0.1:5298/ e2e/fixtures/synth-spread-000000.jpg webkit
```
