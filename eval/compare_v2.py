"""Build the prototype-vs-new comparison table (Markdown) from eval/results JSON files.

Picks the newest result per tag: bl-proto / bl-new, tj-proto / tj-new (run_eval or merged),
gdansk-single-proto / -new, gdansk-tagged-proto / -new, and evidence/real-v2/counts-*.json.

    python eval/compare_v2.py > eval/results/compare-v2.md
"""

from __future__ import annotations

import argparse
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

def num(x: int | float | None) -> str:
    return "—" if x is None else f"{int(x)}"

def derive_synth(d: dict | None) -> dict | None:
    if not d:
        return None
    out = dict(d)
    raw = d.get("raw", {})
    targets = max(1, int(d.get("gt_targets", 0)))
    if out.get("correct_inventory_rate") is None and "shape_top1_hits" in raw:
        out["correct_inventory_rate"] = raw["shape_top1_hits"] / targets
    if out.get("confident_correct_inventory_rate") is None and "confident_correct" in d:
        out["confident_correct_inventory_rate"] = d["confident_correct"] / targets
    if out.get("wrong_inventory_confident") is None and "confident_total" in d and "confident_correct" in d:
        out["wrong_inventory_confident"] = int(d["confident_total"]) - int(d["confident_correct"])
    return out

def derive_single(d: dict | None) -> dict | None:
    if not d:
        return None
    out = dict(d)
    t_n = max(1, int(d.get("target_photos", 0)))
    if out.get("correct_inventory_rate") is None and "top1" in d:
        out["correct_inventory_rate"] = d["top1"]
    if out.get("confident_correct_inventory_rate") is None and "confident_correct" in d:
        out["confident_correct_inventory_rate"] = d["confident_correct"] / t_n
    if out.get("wrong_inventory_confident") is None and "confident_total" in d and "confident_correct" in d:
        out["wrong_inventory_confident"] = int(d["confident_total"]) - int(d["confident_correct"])
    return out


def load(pattern: str) -> tuple[dict | None, Path | None]:
    f = newest(pattern)
    return (json.loads(f.read_text()) if f else None), f


def cell(d: dict | None, key: str, f, frac: bool = False) -> str:
    if not d or d.get(key) is None:
        return "—"
    extra = f" ({d['confident_correct']}/{d['confident_total']})" if frac else ""
    return f(d[key]) + extra


def synth_rows(tag: str, label: str, cols: list[str]) -> tuple[list[str], list[Path]]:
    out = []
    files = [newest(f"*-{tag}-{c}.json") for c in cols]
    S = [json.loads(f.read_text())["subsets"] if f else {} for f in files]
    for subset in ("test-spread", "test-crowded"):
        ds = [derive_synth(x.get(subset)) for x in S]
        if not any(ds):
            continue
        metrics = [
            ("检测召回率", "detection_recall", pct),
            ("检测精确率", "detection_precision", pct),
            ("形状 top-1（已匹配）", "shape_top1_matched", pct),
            ("形状 top-3（已匹配）", "shape_top3_matched", pct),
            ("正确入库率", "correct_inventory_rate", pct),
            ("有把握正确入库率", "confident_correct_inventory_rate", pct),
            ("错误入库数（全部）", "wrong_inventory_all", num),
            ("错误入库数（有把握）", "wrong_inventory_confident", num),
            ("不确定占比", "uncertain_share", pct),
            ("有把握结果的精确率", "confident_precision", pct),
            ("每张秒数（均值）", "seconds_per_image_mean", sec),
        ]
        imgs = next(x for x in ds if x)["images"]
        for name, key, f in metrics:
            fr = key == "confident_precision"
            cells = " | ".join(cell(d, key, f, fr) for d in ds)
            out.append(f"| {label} {subset}（{imgs} 张） | {name} | {cells} |")
    return out, [f for f in files if f]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--extra", action="append", default=[], help="extra column as tag:HeaderLabel")
    args = ap.parse_args()
    cols = ["proto", "new", "pipe"]
    headers = ["原型（1024 px，旧权重）", "新识别器（2048 px，新权重，裁剪验证阈值）", "新识别器 + 流水线验证阈值"]
    for spec in args.extra:
        t, _, h = spec.partition(":")
        cols.append(t)
        headers.append(h or t)
    lines = ["| 测试集 | 指标 | " + " | ".join(headers) + " |", "|---|---|" + "|".join(["---"] * len(cols)) + "|"]
    sources = []
    for tag, label in (("bl", "Blender"), ("tj", "three.js")):
        rows, fs = synth_rows(tag, label, cols)
        lines += rows
        sources += [str(x) for x in fs]
    singles = [load(f"*-gdansk-single-{c}.json") for c in cols]
    sds = [derive_single(d) for d, _ in singles]
    if any(sds):
        x = next(d for d in sds if d)
        lab = f"格但斯克单块实拍 test（{x['target_photos']} 张 23 类 + {x['other_photos']} 张其他）"
        smetrics = [
            ("形状 top-1", "top1", pct),
            ("形状 top-3", "top3", pct),
            ("正确入库率", "correct_inventory_rate", pct),
            ("有把握正确入库率", "confident_correct_inventory_rate", pct),
            ("错误入库数（全部）", "wrong_inventory_all", num),
            ("错误入库数（有把握）", "wrong_inventory_confident", num),
            ("“其他”误收率（任意置信）", "other_false_accept_rate", pct),
            ("“其他”误收率（有把握）", "other_confident_false_accept_rate", pct),
            ("不确定占比", "uncertain_share", pct),
            ("有把握结果的准确率", "confident_precision", pct),
        ]
        for name, key, f in smetrics:
            fr = key == "confident_precision"
            cells = " | ".join(cell(d, key, f, fr) for d in sds)
            lines.append(f"| {lab} | {name} | {cells} |")
        sources += [str(p) for _, p in singles if p]
    tcols = ["proto2" if c == "proto" else ("new2" if c == "new" else c) for c in cols]
    tagged = [load(f"*-gdansk-tagged-{c}.json") for c in tcols]
    tds = []
    for d, _ in tagged:
        if d:
            dd = dict(d)
            dd["dets_per_box"] = d["detections"] / max(1, d["gt_boxes"])
            tds.append(dd)
        else:
            tds.append(None)
    if any(tds):
        x = next(d for d in tds if d)
        lab = f"格但斯克场景实拍（随机 {x['images']} 张，{x['gt_boxes']} 个框）"
        for name, key, f in (
            ("检测召回率（框 IoU≥0.5）", "detection_recall", pct),
            ("检测精确率（所有检出都计入）", "detection_precision", pct),
            ("检测精确率（run_eval 口径：只计 23 类误检）", "detection_precision_run_eval_style", pct),
            ("每框平均检出数", "dets_per_box", sec),
            ("每张秒数（均值）", "seconds_per_image_mean", sec),
            ("每张秒数（最大）", "seconds_per_image_max", sec),
        ):
            cells = " | ".join(cell(d, key, f) for d in tds)
            lines.append(f"| {lab} | {name} | {cells} |")
        sources += [str(p) for _, p in tagged if p]
    cpaths = [Path(f"evidence/real-v2/counts-{c}.json") for c in cols]
    cs = [json.loads(p.read_text())["photos"] if p.exists() else {} for p in cpaths]
    all_keys = sorted({k for m in cs for k in m})
    for key in all_keys:
        ds = [m.get(key) for m in cs]
        def fmt_c(d):
            return "—" if not d else f"{d['detections']} / {d['other']} / {d['uncertain']} / {d['confident']}，{d['total_s']:.1f} s"
        first = next(d for d in ds if d)
        cells = " | ".join(fmt_c(d) for d in ds)
        lines.append(f"| photos/real {key}（{first['size'][0]}×{first['size'][1]}） | 检出 / 其他 / 不确定 / 有把握，耗时 | {cells} |")
    sources += [str(p) for p in cpaths if p.exists()]
    print("\n".join(lines))
    print()
    print("数据来源：" + "，".join(f"`{s}`" for s in sources))


if __name__ == "__main__":
    main()
