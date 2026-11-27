| 图片 | 原图尺寸 | 上传上限 | 实际上传 | 权重 | 总耗时 s | 分割 s | 分类 s | 检出数 | 进程内存峰值 GB | MPS 显存 GB |
|---|---|---|---|---|---|---|---|---|---|---|
| `photos/real/01_spread_on_towel.jpg` | 965×1024 | 1024 | 965×1024 | `weights/shape-baseline` | 20.0 | 12.8 | 7.2 | 508 | 1.76 | 6.99 |
| `photos/real/01_spread_on_towel.jpg` | 965×1024 | 2048 | 965×1024 | `weights/shape` | 20.1 | 12.8 | 7.2 | 508 | 1.87 | 6.99 |
| `photos/real/02_dense_heap_closeup.jpg` | 1024×682 | 1024 | 1024×682 | `weights/shape-baseline` | 26.9 | 23.6 | 3.3 | 258 | 1.42 | 8.78 |
| `photos/real/02_dense_heap_closeup.jpg` | 1024×682 | 2048 | 1024×682 | `weights/shape` | 26.9 | 23.6 | 3.4 | 258 | 1.52 | 8.78 |
| `photos/real/03_bin_with_baseplates.jpg` | 1024×768 | 1024 | 1024×768 | `weights/shape-baseline` | 26.9 | 22.8 | 4.1 | 304 | 1.56 | 8.09 |
| `photos/real/03_bin_with_baseplates.jpg` | 1024×768 | 2048 | 1024×768 | `weights/shape` | 26.9 | 22.9 | 4.1 | 304 | 1.70 | 8.09 |
| `data/synth-bl/test-spread/img/000005.jpg` | 1536×2048 | 1024 | 768×1024 | `weights/shape-baseline` | 10.9 | 10.3 | 0.6 | 34 | 0.98 | 7.73 |
| `data/synth-bl/test-spread/img/000005.jpg` | 1536×2048 | 2048 | 1536×2048 | `weights/shape` | 15.3 | 14.1 | 1.2 | 35 | 1.47 | 10.23 |
| `data/synth-bl/test-crowded/img/000000.jpg` | 2048×1536 | 1024 | 1024×768 | `weights/shape-baseline` | 12.6 | 11.3 | 1.2 | 86 | 1.08 | 8.26 |
| `data/synth-bl/test-crowded/img/000000.jpg` | 2048×1536 | 2048 | 2048×1536 | `weights/shape` | 19.4 | 16.7 | 2.7 | 91 | 1.87 | 11.15 |
| `data/real-public/tagged/photos/1/0_022X_original_1608916900045.jpg` | 2448×3264 | 1024 | 768×1024 | `weights/shape-baseline` | 11.7 | 11.2 | 0.5 | 33 | 1.00 | 7.73 |
| `data/real-public/tagged/photos/1/0_022X_original_1608916900045.jpg` | 2448×3264 | 2048 | 1536×2048 | `weights/shape` | 15.7 | 14.4 | 1.3 | 39 | 1.44 | 11.87 |

来源：`evidence/speed-v2/speed.jsonl`（每行一个新进程：先预热一次，再计时一次；测量时没有其他 GPU 任务）
