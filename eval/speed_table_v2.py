"""Markdown table from evidence/speed-v2/speed.jsonl (written by scripts/speed_v2.sh).

    python eval/speed_table_v2.py > evidence/speed-v2/speed.md
"""

from __future__ import annotations

import json
import sys
from pathlib import Path


def main() -> None:
    src = Path(sys.argv[1] if len(sys.argv) > 1 else "evidence/speed-v2/speed.jsonl")
    rows = [json.loads(line) for line in src.read_text().splitlines() if line.strip()]
    print("| 图片 | 原图尺寸 | 上传上限 | 实际上传 | 权重 | 总耗时 s | 分割 s | 分类 s | 检出数 | 进程内存峰值 GB | MPS 显存 GB |")
    print("|---|---|---|---|---|---|---|---|---|---|---|")
    for r in rows:
        run = r["runs"][-1]
        print(
            f"| `{r['image']}` | {r['source_size'][0]}×{r['source_size'][1]} | {r['max_side']} | {r['upload_size'][0]}×{r['upload_size'][1]} "
            f"| `{r['weights']}` | {run['total_s']:.1f} | {run['segment_s']:.1f} | {run['classify_s']:.1f} | {run['detections']} "
            f"| {r['peak_rss_gb']:.2f} | {r['mps_driver_gb_end']:.2f} |"
        )
    print()
    print(f"来源：`{src}`（每行一个新进程：先预热一次，再计时一次；测量时没有其他 GPU 任务）")


if __name__ == "__main__":
    main()
