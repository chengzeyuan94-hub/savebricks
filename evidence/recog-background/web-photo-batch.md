# 核对页的地板批量资格复测

在本机 Chromium 158 中读取三份原回复、原照片和网页调色板。实际的 `useBatchContrast` 照片检查函数把图像长边缩至 640 像素，交给 `distinctDetections`；随后按目标模具和颜色调用 `canBatchWithPhoto`。每张图使用所有返回的检测估计周围表面。五种小红书背景集合及两张家庭照片的地板标注都在复测前已确定。[冻结的 ID 集合](floor-baseline-reconstruction.json) · [家庭标注](home-floor-labels.json)

“API 首猜”计入待核对、首候选是真实模具且分数至少 0.05 的检测。“网页可批量”还需要符合背景风险和画面对比要求。此数是假设图纸正好需要该模具、颜色时的候选上限。实际核对弹层还按图纸缺件分配候选，每次最多展示 4 件。

下表比较原回复与最终选定的 `review-head-colour-review`。三张图前后复算使用同一 Chromium 版本及完全相同的七份源码与调色板。按相同多边形、相同边框关联原检测 ID。

| 地板集合 | 地板候选，前 → 后 | API 首猜，前 → 后 | 网页可批量，前 → 后 |
|---|---:|---:|---:|
| 小红书集合 1 | 25 → 25 | 20 → 18 | 3 → 3 |
| 小红书集合 2 | 25 → 25 | 19 → 17 | 2 → 2 |
| 小红书集合 3 | 25 → 25 | 20 → 18 | 4 → 4 |
| 小红书集合 4 | 25 → 25 | 19 → 17 | 3 → 3 |
| 小红书集合 5 | 25 → 25 | 20 → 18 | 4 → 4 |
| 家庭 IMG_7619 | 27 → 26 | 19 → 18 | 13 → 12 |
| 家庭 IMG_7621 | 22 → 21 | 12 → 12 | 10 → 10 |

小红书五种还原方案中，网页仍允许进入批量候选的地板 ID 的并集是 d250、d252、d277、d313。这五组前后各自允许通过的 ID 完全相同。家庭 IMG_7619 减少的一条是 d42。三个场景全图中，满足网页批量资格的检测分别为 181→181、126→125、61→61。逐项证据记录地板 ID、源码与调色板 SHA-256 和 Chromium 版本。[原回复](web-photo-before.json) · [选定策略](web-photo-after.json)

### 工作区界面更新后的复算

18:43 再次冻结当时的网页，用相同的三张照片分别重放旧 API 和选定 API 的输出。更新后的网页仅当 `background_risk === true` 时按背景风险处理，并检查手动候选的数组类型、模具字符串与分数有效性。`TargetReview` 继续调用 `canBatchWithPhoto(item, distinct)`。每个场景的原、新回复分别与上一版网页逐项对照，地板候选 ID、全图统计均相同。当前网页上的小红书五组批量上限仍为 3、2、4、3、4；两张家庭照片为 13→12、10→10。全图批量资格分别为 181→181、126→125、61→61。[当前网页与旧 API](web-photo-current-before.json) · [当前网页与选定 API](web-photo-current-after.json)

从仓库根目录运行，`PHOTO_DIR` 内应有两张家庭照片上传版 PNG 与对应的旧 API 回复。后测重用首轮保存的源码与调色板快照。脚本仅输出计数、检测 ID 和校验信息，浏览器从内存解码实拍资料。[复测脚本](../../eval/replay_batch_photo.mjs)

```sh
SNAPSHOT=$(mktemp -d)
node eval/replay_batch_photo.mjs --phase before --snapshot "$SNAPSHOT" \
  --home "$PHOTO_DIR" --output /tmp/web-photo-before.json
node eval/replay_batch_photo.mjs --phase after --snapshot "$SNAPSHOT" \
  --home "$PHOTO_DIR" --selected "$SELECTED_RESPONSES" --output /tmp/web-photo-after.json
```
