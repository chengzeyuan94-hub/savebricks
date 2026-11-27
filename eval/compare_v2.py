"""Build the prototype-vs-new comparison table (Markdown) from eval/results JSON files.

Picks the newest result per tag: bl-proto / bl-new, tj-proto / tj-new (run_eval or merged),
gdansk-single-proto / -new, gdansk-tagged-proto / -new, and evidence/real-v2/counts-*.json.

    python eval/compare_v2.py > eval/results/compare-v2.md
"""

from __future__ import annotations

import json
from pathlib import Path

R = Path("eval/results")


def newest(pattern: str) -> Path | None:
    files = sorted(R.glob(pattern))
    return files[-1] if files else None


def pct(x: float | None) -> str:
    return "—" if x is None else f"{100 * x:.1f}%"


def sec(x: float | None) -> str:
    return "—" if x is None else f"{x:.1f}"


def load(pattern: str) -> tuple[dict | None, Path | None]:
    f = newest(pattern)
    return (json.loads(f.read_text()) if f else None), f


def cell(d: dict | None, key: str, f, frac: bool = False) -> str:
    if not d or d.get(key) is None:
        return "—"
    extra = f" ({d['confident_correct']}/{d['confident_total']})" if frac else ""
    return f(d[key]) + extra


def synth_rows(tag: str, label: str) -> list[str]:
    out = []
    files = [newest(f"*-{tag}-{c}.json") for c in ("proto", "new", "pipe")]
    S = [json.loads(f.read_text())["subsets"] if f else {} for f in files]
    for subset in ("test-spread", "test-crowded"):
        a, b, t = (x.get(subset) for x in S)
        if not a and not b:
            continue
        metrics = [
            ("检测召回率", "detection_recall", pct),
            ("检测精确率", "detection_precision", pct),
            ("形状 top-1（已匹配）", "shape_top1_matched", pct),
            ("形状 top-3（已匹配）", "shape_top3_matched", pct),
            ("不确定占比", "uncertain_share", pct),
            ("有把握结果的精确率", "confident_precision", pct),
            ("每张秒数（均值）", "seconds_per_image_mean", sec),
        ]
        imgs = (a or b)["images"]
        for name, key, f in metrics:
            fr = key == "confident_precision"
            out.append(f"| {label} {subset}（{imgs} 张） | {name} | {cell(a, key, f, fr)} | {cell(b, key, f, fr)} | {cell(t, key, f, fr)} |")
    return out, [f for f in files if f]


def main() -> None:
    lines = ["| 测试集 | 指标 | 原型（1024 px，旧权重） | 新识别器（2048 px，新权重，裁剪验证阈值） | 新识别器 + 流水线验证阈值 |", "|---|---|---|---|---|"]
    sources = []
    for tag, label in (("bl", "Blender"), ("tj", "three.js")):
        rows, fs = synth_rows(tag, label)
        lines += rows
        sources += [str(x) for x in fs]
    (a, pa), (b, pb), (t, pt) = (load(f"*-gdansk-single-{c}.json") for c in ("proto", "new", "pipe"))
    if a or b:
        x = a or b
        lab = f"格但斯克单块实拍 test（{x['target_photos']} 张 23 类 + {x['other_photos']} 张其他）"
        for name, key in (("形状 top-1", "top1"), ("形状 top-3", "top3"), ("“其他”误收率（任意置信）", "other_false_accept_rate"), ("“其他”误收率（有把握）", "other_confident_false_accept_rate"), ("不确定占比", "uncertain_share"), ("有把握结果的准确率", "confident_precision")):
            fr = key == "confident_precision"
            lines.append(f"| {lab} | {name} | {cell(a, key, pct, fr)} | {cell(b, key, pct, fr)} | {cell(t, key, pct, fr)} |")
        sources += [str(x) for x in (pa, pb, pt) if x]
    (a, pa), (b, pb), (t, pt) = (load(f"*-gdansk-tagged-{c}.json") for c in ("proto2", "new2", "pipe"))
    if a or b:
        x = a or b
        n_b = f"，新识别器只完成 {b['images']} 张" if (b and a and b["images"] != a["images"]) else ""
        lab = f"格但斯克场景实拍（随机 {x['images']} 张，{x['gt_boxes']} 个框{n_b}）"
        for name, key, f in (("检测召回率（框 IoU≥0.5）", "detection_recall", pct), ("检测精确率（所有检出都计入）", "detection_precision", pct), ("检测精确率（run_eval 口径：只计 23 类误检）", "detection_precision_run_eval_style", pct), ("每张秒数（均值）", "seconds_per_image_mean", sec), ("每张秒数（最大）", "seconds_per_image_max", sec)):
            lines.append(f"| {lab} | {name} | {cell(a, key, f)} | {cell(b, key, f)} | {cell(t, key, f)} |")
        sources += [str(x) for x in (pa, pb, pt) if x]
    cp, cn = Path("evidence/real-v2/counts-proto.json"), Path("evidence/real-v2/counts-new.json")
    A = json.loads(cp.read_text())["photos"] if cp.exists() else {}
    B = json.loads(cn.read_text())["photos"] if cn.exists() else {}
    cq = Path("evidence/real-v2/counts-pipe.json")
    T = json.loads(cq.read_text())["photos"] if cq.exists() else {}
    for key in sorted(set(A) | set(B)):
        a, b, t = A.get(key), B.get(key), T.get(key)

        def c(d):
            return "—" if not d else f"{d['detections']} / {d['other']} / {d['uncertain']} / {d['confident']}，{d['total_s']:.1f} s"

        lines.append(f"| photos/real {key}（{(a or b)['size'][0]}×{(a or b)['size'][1]}） | 检出 / 其他 / 不确定 / 有把握，耗时 | {c(a)} | {c(b)} | {c(t)} |")
    if A or B:
        sources += [str(x) for x in (cp, cn, cq) if x.exists()]
    print("\n".join(lines))
    print()
    print("数据来源：" + "，".join(f"`{s}`" for s in sources))


if __name__ == "__main__":
    main()
