# v10-U5 性能回放

终版生产入口 HTML 的 SHA-256 为 `4449e966218de4a68e41fe92a0f4eb49c72b8cb1f3aab3d5165e5dd63ee3c478`。各版使用相同图纸、库存和临时本地服务，每次测量建立全新浏览器上下文。详情测试在首张卡出现后停留 2.4 秒，下行 1.6 Mbps、延迟 150 ms。终点取详情画布首次绘制模型三角形后的下一帧。

| 终版验收 | 记录 | 如何读取 |
| --- | --- | --- |
| U4 与 U5 直接比较 | [四端 40 次](accepted-vs-u4/detail-entry.json) | `u4` 是已交付的 U4，`u5` 是终版。每个视口两版各五次。记录含点击后的全部请求。 |
| U3 与 U5 原始预载回归 | [四端 40 次](accepted-vs-u3/detail-entry.json) | 此模式保留原脚本的版本键。冻结的 U3 对应 `u3`，本次终版 U5 对应 `u4`。 |
| 空闲预载边界 | [请求和错误恢复](accepted-vs-u4/detail-idle-policy.json) | 空结果和离开后重型请求均为 0。网格故障恢复后可以绘制模型。 |
| U4 与 U5 冷首屏 | [十次原始数据和中位数](cold-accepted-attempt-1.jsonl) | Chromium 手机视口、关闭缓存、4 倍 CPU 降速。原脚本对首屏大小、首页可交互、首次引导和隐私弹出时间的断言均通过。 |

在同机 U4 / U5 对照中，点击前的 WebGL 上下文均为 0，点击后每轮 Chromium 请求数均从 15 降至 13，WebKit 均从 20 降至 18。四个视口每组都实际完成了五次点击和模型绘制。[小屏 WebKit 实测画面](accepted-vs-u4/detail-webkit-375.png) · [桌面画面](accepted-vs-u4/detail-chromium-1280.png)

## 调整前的记录

- 增加图纸入口预热前，负载较高的一轮 U3 对照在 390 宽度触发耗时断言，同机 U4 / U5 直接对照也测到 1406 → 1555 ms。二者分别保留了失败日志及五对原始测量。[第一次失败](intermediate/before-route-warmup/detail-first-attempt.log) · [同机直接比较](intermediate/before-route-warmup/paired-390/detail-entry.json)
- 加入入口预热、仍等待 250 ms 的中间构建，四端直接对照均通过。随后对 U3 的回归有一次 WebKit 点击前网格尚未下完。终版把卡片出现后的等待减至 50 ms，保留空闲回调及原断言。[中间构建的直接比较](intermediate/route-warmup-250ms/paired-shipping/detail-entry.json) · [WebKit 未完成网格预载的原始记录](intermediate/route-warmup-250ms/detail-shipping-first-attempt.log)
