"""Merge sharded eval/run_eval.py JSON files without changing metric definitions."""

from __future__ import annotations

import argparse
import json
from collections import Counter
from datetime import datetime
from pathlib import Path

import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from run_eval import markdown


def merge_subset(parts: list[dict]) -> dict:
    total_images = sum(r["images"] for r in parts)
    targets = sum(r["gt_targets"] for r in parts)
    tp = sum(r["raw"]["matched_targets"] for r in parts)
    fp = sum(r["raw"]["counted_false_positives"] for r in parts)
    detections = sum(r["raw"]["detections"] for r in parts)
    matched_total = sum(r["raw"]["matched_total"] for r in parts)
    nonunc_n = sum(r["raw"]["nonuncertain_matched"] for r in parts)
    nonunc_c = sum(r["raw"]["nonuncertain_correct"] for r in parts)
    conf_total = sum(r["confident_total"] for r in parts)
    conf_correct = sum(r["confident_correct"] for r in parts)
    top1_hits = sum(r["raw"]["shape_top1_hits"] for r in parts)
    fp_cat = sum(r["raw"]["unmatched_or_distractor_catalogue"] for r in parts)
    new_counts = {
        key: sum(r["raw"][key] for r in parts)
        for key in ("matched_wrong_catalogue", "matched_pred_other")
        if all(r["raw"].get(key) is not None for r in parts)
    }
    confusion = Counter()
    colour_confusion = Counter()
    for r in parts:
        confusion.update({(x["true"], x["predicted"]): x["count"] for x in r["confusions"]})
        colour_confusion.update({(x["true"], x["predicted"]): x["count"] for x in r.get("colour_confusions", [])})
    per_image = sorted((x for r in parts for x in r["per_image"]), key=lambda x: x["image"])
    sec_sum = sum(r["seconds_per_image_mean"] * r["images"] for r in parts)
    def weighted_time(key):
        return sum(r["timings_mean"][key] * r["images"] for r in parts) / max(1, total_images)
    return {
        "subset": parts[0]["subset"],
        "images": total_images,
        "gt_targets": targets,
        "detection_recall": tp / max(1, targets),
        "detection_precision": tp / max(1, tp + fp),
        "raw": {
            "matched_targets": tp,
            "matched_total": matched_total,
            "detections": detections,
            "counted_false_positives": fp,
            "unmatched_or_distractor_other": sum(r["raw"]["unmatched_or_distractor_other"] for r in parts),
            "unmatched_or_distractor_catalogue": sum(r["raw"]["unmatched_or_distractor_catalogue"] for r in parts),
            **new_counts,
            "shape_top1_hits": top1_hits,
            "shape_top3_hits": sum(r["raw"]["shape_top3_hits"] for r in parts),
            "colour_hits": sum(r["raw"]["colour_hits"] for r in parts),
            "uncertain_count": sum(r["raw"]["uncertain_count"] for r in parts),
            "nonuncertain_matched": nonunc_n,
            "nonuncertain_correct": nonunc_c,
        },
        "shape_top1_matched": top1_hits / max(1, matched_total),
        "shape_top3_matched": sum(r["raw"]["shape_top3_hits"] for r in parts) / max(1, matched_total),
        "correct_inventory_rate": top1_hits / max(1, targets),
        "confident_correct_inventory_rate": conf_correct / max(1, targets),
        "colour_accuracy_matched": sum(r["raw"]["colour_hits"] for r in parts) / max(1, matched_total),
        "uncertain_share": sum(r["raw"]["uncertain_count"] for r in parts) / max(1, detections),
        "top1_nonuncertain_matched": nonunc_c / max(1, nonunc_n),
        "confident_precision": conf_correct / max(1, conf_total),
        "confident_total": conf_total,
        "confident_correct": conf_correct,
        "wrong_inventory_all": fp_cat + new_counts["matched_wrong_catalogue"] if "matched_wrong_catalogue" in new_counts else None,
        "wrong_inventory_confident": conf_total - conf_correct,
        "seconds_per_image_mean": sec_sum / max(1, total_images),
        "seconds_per_image_max": max(r["seconds_per_image_max"] for r in parts),
        "parts_per_image_mean": sum(r["parts_per_image_mean"] * r["images"] for r in parts) / max(1, total_images),
        "parts_per_image_max": max(r["parts_per_image_max"] for r in parts),
        "timings_mean": {k: weighted_time(k) for k in ["segment_s", "classify_s", "total_s"]},
        "confusions": [{"true": a, "predicted": b, "count": c} for (a, b), c in confusion.most_common(15)],
        "colour_confusions": [{"true": a, "predicted": b, "count": c} for (a, b), c in colour_confusion.most_common(10)],
        "per_image": per_image,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("jsons", nargs="+")
    ap.add_argument("--out", default="eval/results")
    ap.add_argument("--tag", default="", help="name the merged file <stamp>-<tag>.json/.md instead of latest.md")
    args = ap.parse_args()
    by_subset = {}
    for name in args.jsons:
        data = json.loads(Path(name).read_text())
        for subset, result in data["subsets"].items():
            by_subset.setdefault(subset, []).append(result)
    first = json.loads(Path(args.jsons[0]).read_text())
    merged = {"timestamp": datetime.now().isoformat(timespec="seconds"), "merged_from": list(args.jsons), "subsets": {}}
    for key in ("data", "weights", "max_side", "classes"):
        if key in first:
            merged[key] = first[key]
    for subset, rows in by_subset.items():
        rows.sort(key=lambda r: min(x["image"] for x in r["per_image"]))
        merged["subsets"][subset] = merge_subset(rows)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    path = out / f"{stamp}{('-' + args.tag) if args.tag else ''}.json"
    path.write_text(json.dumps(merged, indent=2), encoding="utf-8")
    md = out / (f"{stamp}-{args.tag}.md" if args.tag else "latest.md")
    md.write_text(markdown(merged), encoding="utf-8")
    print(f"wrote {path} and {md}")


if __name__ == "__main__":
    main()
