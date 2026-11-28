"""Step 0 error breakdown for matched targets whose top-1 prediction is wrong.

Usage:
    .venv/bin/python eval/error_breakdown.py .tmp/details/bl-new-s0.jsonl .tmp/details/bl-new-s1.jsonl
"""

from __future__ import annotations

import json
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from api.shape import OTHER, load_parts


def classify_error(true_id: str, pred_id: str, parts: dict[str, dict[str, Any]]) -> str:
    if pred_id == OTHER:
        return "判成“其他”"
    tp = parts.get(true_id)
    pp = parts.get(pred_id)
    if not tp or not pp:
        return "其余"
    t_dim = tuple(sorted((int(tp["w"]), int(tp["d"]))))
    p_dim = tuple(sorted((int(pp["w"]), int(pp["d"]))))
    same_kind = tp.get("kind") == pp.get("kind")
    if not same_kind and t_dim == p_dim:
        return "砖和板互换（占地相同）"
    if same_kind:
        diff = abs(t_dim[0] - p_dim[0]) + abs(t_dim[1] - p_dim[1])
        if diff == 1:
            return "长或宽差一格"
        if diff >= 2:
            return "差两格以上"
    return "其余"


def pps_bin(pps: float | None) -> str:
    if pps is None:
        return "未知"
    if pps < 30:
        return "<30"
    if pps < 40:
        return "30–40"
    if pps < 50:
        return "40–50"
    return ">=50"


CATS = ["长或宽差一格", "差两格以上", "砖和板互换（占地相同）", "判成“其他”", "其余"]


def summarize_subset(name: str, rows: list[dict[str, Any]], parts: dict[str, dict[str, Any]]) -> str:
    total = len(rows)
    correct = sum(1 for r in rows if r["true"] == r["predicted"])
    top3_ok = sum(1 for r in rows if r["true"] in r["top3"])
    errs = [r for r in rows if r["true"] != r["predicted"]]
    n_err = len(errs)
    in_top3_err = sum(1 for r in errs if r["true"] in r["top3"])
    cat_counts = Counter(classify_error(r["true"], r["predicted"], parts) for r in errs)
    lines = [
        f"### {name}（已匹配 {total}，top-1 对 {correct} = {100*correct/max(1,total):.1f}%，错 {n_err}，错例中真值在 top-3 内 {in_top3_err} = {100*in_top3_err/max(1,n_err):.1f}%，top-3 {100*top3_ok/max(1,total):.1f}%）",
        "",
        "| 错误类型 | 数量 | 占全部错误 |",
        "|---|---|---|",
    ]
    for c in CATS:
        n = cat_counts[c]
        lines.append(f"| {c} | {n} | {100*n/max(1,n_err):.1f}% |")
    key_share = (cat_counts["长或宽差一格"] + cat_counts["砖和板互换（占地相同）"]) / max(1, n_err)
    lines.append(f"| **差一格 + 砖板互换合计** | **{cat_counts['长或宽差一格'] + cat_counts['砖和板互换（占地相同）']}** | **{100*key_share:.1f}%** |")
    lines.append("")

    lines.append("| 姿态 | 已匹配 | top-1 错 | 错误率 | 差一格 | 差两格+ | 砖板互换 | 判其他 | 其余 |")
    lines.append("|---|---|---|---|---|---|---|---|---|")
    by_pose: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in rows:
        by_pose[r.get("pose", "unknown")].append(r)
    for pose in ("up", "down", "side", "unknown"):
        pr = by_pose.get(pose)
        if not pr:
            continue
        pe = [r for r in pr if r["true"] != r["predicted"]]
        pc = Counter(classify_error(r["true"], r["predicted"], parts) for r in pe)
        lines.append(
            f"| {pose} | {len(pr)} | {len(pe)} | {100*len(pe)/max(1,len(pr)):.1f}% | "
            + " | ".join(str(pc[c]) for c in CATS)
            + " |"
        )
    lines.append("")

    lines.append("| px_per_stud 分档 | 已匹配 | top-1 错 | 错误率 | 差一格 | 差两格+ | 砖板互换 | 判其他 | 其余 |")
    lines.append("|---|---|---|---|---|---|---|---|---|")
    by_pps: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in rows:
        by_pps[pps_bin(r.get("px_per_stud"))].append(r)
    for b in ("<30", "30–40", "40–50", ">=50", "未知"):
        br = by_pps.get(b)
        if not br:
            continue
        be = [r for r in br if r["true"] != r["predicted"]]
        bc = Counter(classify_error(r["true"], r["predicted"], parts) for r in be)
        lines.append(
            f"| {b} | {len(br)} | {len(be)} | {100*len(be)/max(1,len(br)):.1f}% | "
            + " | ".join(str(bc[c]) for c in CATS)
            + " |"
        )
    lines.append("")
    return "\n".join(lines)


def main() -> None:
    parts = load_parts(".")
    by_sub: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for p in sys.argv[1:]:
        for line in Path(p).read_text(encoding="utf-8").splitlines():
            if line.strip():
                row = json.loads(line)
                by_sub[row["subset"]].append(row)
    for sub in ("test-spread", "test-crowded"):
        if sub in by_sub:
            print(summarize_subset(f"Blender {sub}", by_sub[sub], parts))


if __name__ == "__main__":
    main()
