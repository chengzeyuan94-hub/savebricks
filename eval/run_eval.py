"""Run the full recognition pipeline on held-out synthetic test sets."""

from __future__ import annotations

import argparse
import json
import time
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Any

import io

import numpy as np
from PIL import Image

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from api.colour import ColourMatcher
from api.segment import BrickSegmenter
from api.server import public_detection
from api.shape import OTHER, ShapeClassifier, load_parts


def id_map_array(path: Path) -> np.ndarray:
    arr = np.asarray(Image.open(path).convert("RGB"), dtype=np.uint32)
    return arr[:, :, 0] + arr[:, :, 1] * 256 + arr[:, :, 2] * 65536


def _seg_cached(image: Image.Image, segmenter: BrickSegmenter) -> tuple[Any, bool]:
    """Segmentation, optionally cached in $SEG_CACHE (key = pixels + segmenter settings).

    Segmentation does not depend on the shape weights, so two configurations that send the
    same pixels (three.js 1024 px images under max side 1024 and 2048) can share it. A cached
    result keeps the segment time measured when it was computed.
    """
    import copy
    import hashlib
    import os
    import pickle

    cache_dir = os.environ.get("SEG_CACHE")
    if not cache_dir:
        return segmenter.segment(image), False
    settings = (segmenter.model_id, segmenter.points_per_crop, segmenter.grid_cols, segmenter.grid_rows, segmenter.overlap, segmenter.pred_iou_thresh, segmenter.stability_score_thresh, getattr(segmenter, "tile_target", 0))
    rm_sh = bool(getattr(segmenter, "remove_shadows", False))
    mg_fr = bool(getattr(segmenter, "merge_fragments", False))
    if rm_sh or mg_fr:
        c_cfg = tuple(sorted((getattr(segmenter, "contour_config", {}) or {}).items()))
        settings = settings + (rm_sh, mg_fr, c_cfg)
    key = hashlib.sha1(np.asarray(image).tobytes() + repr(settings).encode()).hexdigest()
    path = Path(cache_dir) / f"{key}.pkl"
    if path.exists():
        seg = pickle.loads(path.read_bytes())
        for d in seg.detections:
            shp, bits = d["mask"]
            d["mask"] = np.unpackbits(bits, count=shp[0] * shp[1]).reshape(shp).astype(bool)
        return seg, True
    seg = segmenter.segment(image)
    packed = copy.copy(seg)
    packed.detections = [dict(d, mask=(d["mask"].shape, np.packbits(d["mask"]))) for d in seg.detections]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(pickle.dumps(packed))
    return seg, False


def pipeline_recognize(image: Image.Image, segmenter: BrickSegmenter, shape: ShapeClassifier, colour: ColourMatcher) -> tuple[list[dict[str, Any]], dict[str, float], bool]:
    total0 = time.perf_counter()
    seg, cached = _seg_cached(image, segmenter)
    t1 = time.perf_counter()
    shape.classify_detections(image, seg.detections)
    colour.analyse(image, seg.detections)
    classify_s = time.perf_counter() - t1
    total = (seg.elapsed_s + classify_s) if cached else time.perf_counter() - total0
    return seg.detections, {"segment_s": seg.elapsed_s, "classify_s": classify_s, "total_s": total, "segment_cached": cached}, seg.crowded


def load_scene(setdir: Path, parts: dict[str, dict[str, Any]], subset: str) -> list[dict[str, Any]]:
    rows = []
    for meta_path in sorted((setdir / "meta").glob("*.json")):
        stem = meta_path.stem
        img = setdir / "img" / f"{stem}.jpg"
        inst = setdir / "inst" / f"{stem}.png"
        if img.exists() and inst.exists():
            rows.append({"stem": stem, "meta_path": meta_path, "img": img, "inst": inst, "subset": subset})
    return rows


def prepare_upload(image: Image.Image, max_side: int) -> Image.Image:
    """What the web client sends: downscale to <= max_side and re-encode as JPEG q=0.9."""
    if not max_side or max(image.size) <= max_side:
        return image
    s = max_side / max(image.size)
    small = image.resize((round(image.width * s), round(image.height * s)), Image.BILINEAR)
    buf = io.BytesIO()
    small.save(buf, format="JPEG", quality=90)
    buf.seek(0)
    return Image.open(buf).convert("RGB")


def build_gt(scene: dict[str, Any], parts: dict[str, dict[str, Any]], size: tuple[int, int] | None = None) -> tuple[np.ndarray, list[dict[str, Any]]]:
    """GT id map; when the image was downscaled for inference, the id map is resized (nearest) to it."""
    meta = json.loads(scene["meta_path"].read_text(encoding="utf-8"))
    idmap = id_map_array(scene["inst"])
    if size is not None and (idmap.shape[1], idmap.shape[0]) != tuple(size):
        idmap = np.asarray(Image.fromarray(idmap.astype(np.int32), mode="I").resize(size, Image.NEAREST), dtype=np.uint32)
    labels = np.full(idmap.shape, -1, dtype=np.int32)
    infos: list[dict[str, Any]] = []
    catalogue = set(parts)
    for idx, inst in enumerate(meta.get("instances", [])):
        iid = int(inst["id"])
        mask = idmap == iid
        area = int(mask.sum())
        raw = str(inst.get("part", ""))
        is_cat = raw in catalogue
        distractor = raw.startswith("other")
        if scene["subset"] == "test-spread":
            target = is_cat and area > 0
        else:
            target = is_cat and area > 0 and float(inst.get("visible_frac", 0.0)) >= 0.6
        info = {
            "index": idx,
            "instance_id": iid,
            "part": raw,
            "catalogue": is_cat,
            "distractor": distractor,
            "target": target,
            "colour": inst.get("colour"),
            "pose": inst.get("pose", "unknown"),
            "visible_frac": float(inst.get("visible_frac", 0.0)),
            "area": area,
            "mask": mask,
        }
        infos.append(info)
        labels[mask] = idx
    return labels, infos


def match_detections(detections: list[dict[str, Any]], gt_labels: np.ndarray, gt_infos: list[dict[str, Any]]) -> tuple[dict[int, int], dict[int, float]]:
    """Greedy one-to-one matching at IoU >= .5 using the disjoint GT id map."""
    candidates: list[tuple[float, int, int]] = []
    gt_areas = np.array([g["area"] for g in gt_infos], dtype=np.float32)
    for di, det in enumerate(detections):
        mask = det.get("mask")
        if mask is None or not np.any(mask) or mask.shape != gt_labels.shape:
            continue
        labs = gt_labels[mask]
        labs = labs[labs >= 0]
        if not len(labs):
            continue
        counts = np.bincount(labs, minlength=len(gt_infos))
        for gi in np.nonzero(counts)[0].tolist():
            inter = float(counts[gi])
            union = float(mask.sum()) + float(gt_areas[gi]) - inter
            iou = inter / max(1.0, union)
            if iou >= 0.5:
                candidates.append((iou, di, gi))
    candidates.sort(reverse=True)
    used_d: set[int] = set()
    used_g: set[int] = set()
    matches: dict[int, int] = {}
    ious: dict[int, float] = {}
    for iou, di, gi in candidates:
        if di in used_d or gi in used_g:
            continue
        used_d.add(di)
        used_g.add(gi)
        matches[di] = gi
        ious[di] = iou
    return matches, ious


def public_shape(det: dict[str, Any], classes: set[str] | None = None) -> tuple[str, list[str], bool]:
    pub = public_detection(det)
    part = str(pub["part"])
    if classes is not None and part not in classes:
        # scoring restricted to the target classes: any other part is "other"
        part = OTHER
    return part, [str(c["part"]) for c in pub["candidates"]], bool(pub["uncertain"])


def evaluate_subset(rows: list[dict[str, Any]], segmenter: BrickSegmenter, shape: ShapeClassifier, colour: ColourMatcher, parts: dict[str, dict[str, Any]], subset: str, max_side: int = 0, classes: set[str] | None = None, details: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    all_targets = 0
    matched_targets: set[tuple[str, int]] = set()
    raw_detection_count = 0
    fp_counted = 0
    fp_unmatched_other = 0
    fp_unmatched_catalogue = 0
    matched_wrong_catalogue = 0
    matched_pred_other = 0
    matched_total = 0
    shape_top1_hits = 0
    shape_top3_hits = 0
    colour_hits = 0
    uncertain_count = 0
    nonuncertain_matched = 0
    nonuncertain_correct = 0
    confident_total = 0
    confident_correct = 0
    confusion: Counter[tuple[str, str]] = Counter()
    colour_confusion: Counter[tuple[str, str]] = Counter()
    timings: list[dict[str, float]] = []
    part_counts: list[int] = []
    per_image: list[dict[str, Any]] = []

    for scene in rows:
        scene_meta = json.loads(scene["meta_path"].read_text(encoding="utf-8"))
        cam = scene_meta.get("camera", {})
        px_per_stud = cam.get("px_per_stud") or (float(cam["px_per_1x2"]) / 2.0 if "px_per_1x2" in cam else None)
        image = prepare_upload(Image.open(scene["img"]).convert("RGB"), max_side)
        detections, timing, crowded_flag = pipeline_recognize(image, segmenter, shape, colour)
        timings.append(timing)
        gt_parts = {k: v for k, v in parts.items() if k in classes} if classes is not None else parts
        gt_labels, gt_infos = build_gt(scene, gt_parts, image.size)
        target_indices = {g["index"] for g in gt_infos if g["target"]}
        targets_here = len(target_indices)
        all_targets += targets_here
        part_counts.append(targets_here)
        matches, ious = match_detections(detections, gt_labels, gt_infos)
        matched_detection_indices = set(matches)
        raw_detection_count += len(detections)
        image_confident_total = 0
        image_confident_correct = 0

        for di, det in enumerate(detections):
            pred, pred_top3, uncertain = public_shape(det, classes)
            confident = (not uncertain) and pred != OTHER
            if uncertain:
                uncertain_count += 1
            gi = matches.get(di)
            matched_target = gi is not None and gi in target_indices
            if confident:
                confident_total += 1
                image_confident_total += 1
            if gi is None or not matched_target:
                # Unmatched/distractor detections count as detection false positives only
                # when the recogniser assigns them a catalogue part.
                if pred != OTHER:
                    fp_counted += 1
                    fp_unmatched_catalogue += 1
                else:
                    fp_unmatched_other += 1
                continue
            gt = gt_infos[gi]
            matched_targets.add((scene["stem"], gi))
            matched_total += 1
            true_part = str(gt["part"])
            if pred == true_part:
                shape_top1_hits += 1
            elif pred == OTHER:
                matched_pred_other += 1
            else:
                matched_wrong_catalogue += 1
            if true_part in pred_top3[:3]:
                shape_top3_hits += 1
            true_colour = int(gt.get("colour", -2))
            pred_colour = int(det.get("colour", -1))
            if pred_colour == true_colour:
                colour_hits += 1
            else:
                colour_confusion[(str(true_colour), str(pred_colour))] += 1
            if not uncertain:
                nonuncertain_matched += 1
                nonuncertain_correct += int(pred == true_part)
            if confident:
                ok = int(pred == true_part)
                confident_correct += ok
                image_confident_correct += ok
            if pred != true_part:
                confusion[(true_part, pred)] += 1
            if details is not None:
                shp = det.get("shape")
                scale_ratio = image.width / max(1, int(scene_meta.get("width", image.width)))
                eff_pps = float(px_per_stud) * scale_ratio if px_per_stud is not None else None
                details.append(
                    {
                        "subset": subset,
                        "image": scene["stem"],
                        "gt_index": int(gi),
                        "true": true_part,
                        "predicted": pred,
                        "top3": pred_top3[:3],
                        "uncertain": uncertain,
                        "confident": confident,
                        "pose": str(gt.get("pose", "unknown")),
                        "visible_frac": float(gt.get("visible_frac", 0.0)),
                        "px_per_stud": round(eff_pps, 2) if eff_pps is not None else None,
                        "iou": round(float(ious.get(di, 0.0)), 4),
                        "area": int(det.get("area", 0)),
                        "top_prob": round(float(getattr(shp, "top_prob", 0.0)), 4) if shp is not None else 0.0,
                        "margin": round(float(getattr(shp, "margin", 0.0)), 4) if shp is not None else 0.0,
                    }
                )

        per_image.append(
            {
                "image": scene["stem"],
                "size": [image.width, image.height],
                "targets": targets_here,
                "detections": len(detections),
                "matches": sum(1 for di, gi in matches.items() if gi in target_indices),
                "timings": timing,
                "crowded": crowded_flag,
                "confident_precision": image_confident_correct / max(1, image_confident_total),
            }
        )
        print(
            f"[eval] {subset} {scene['stem']}: {len(per_image)}/{len(rows)} "
            f"det={len(detections)} match={sum(1 for di, gi in matches.items() if gi in target_indices)}/{targets_here} "
            f"total_s={timing['total_s']:.2f}",
            flush=True,
        )

    recall = len(matched_targets) / max(1, all_targets)
    tp = len(matched_targets)
    precision = tp / max(1, tp + fp_counted)
    wrong_inventory_all = fp_unmatched_catalogue + matched_wrong_catalogue
    wrong_inventory_confident = confident_total - confident_correct
    seconds = [t["total_s"] for t in timings]
    result = {
        "subset": subset,
        "images": len(rows),
        "gt_targets": all_targets,
        "detection_recall": recall,
        "detection_precision": precision,
        "raw": {
            "matched_targets": tp,
            "matched_total": matched_total,
            "detections": raw_detection_count,
            "shape_top1_hits": shape_top1_hits,
            "shape_top3_hits": shape_top3_hits,
            "colour_hits": colour_hits,
            "uncertain_count": uncertain_count,
            "nonuncertain_matched": nonuncertain_matched,
            "nonuncertain_correct": nonuncertain_correct,
            "counted_false_positives": fp_counted,
            "unmatched_or_distractor_other": fp_unmatched_other,
            "unmatched_or_distractor_catalogue": fp_unmatched_catalogue,
            "matched_wrong_catalogue": matched_wrong_catalogue,
            "matched_pred_other": matched_pred_other,
        },
        "shape_top1_matched": shape_top1_hits / max(1, matched_total),
        "shape_top3_matched": shape_top3_hits / max(1, matched_total),
        "correct_inventory_rate": shape_top1_hits / max(1, all_targets),
        "confident_correct_inventory_rate": confident_correct / max(1, all_targets),
        "colour_accuracy_matched": colour_hits / max(1, matched_total),
        "uncertain_share": uncertain_count / max(1, raw_detection_count),
        "top1_nonuncertain_matched": nonuncertain_correct / max(1, nonuncertain_matched),
        "confident_precision": confident_correct / max(1, confident_total),
        "confident_total": confident_total,
        "confident_correct": confident_correct,
        "wrong_inventory_all": wrong_inventory_all,
        "wrong_inventory_confident": wrong_inventory_confident,
        "seconds_per_image_mean": float(np.mean(seconds)) if seconds else 0.0,
        "seconds_per_image_max": float(np.max(seconds)) if seconds else 0.0,
        "parts_per_image_mean": float(np.mean(part_counts)) if part_counts else 0.0,
        "parts_per_image_max": int(max(part_counts)) if part_counts else 0,
        "timings_mean": {
            "segment_s": float(np.mean([t["segment_s"] for t in timings])) if timings else 0.0,
            "classify_s": float(np.mean([t["classify_s"] for t in timings])) if timings else 0.0,
            "total_s": float(np.mean(seconds)) if seconds else 0.0,
        },
        "confusions": [
            {"true": t, "predicted": p, "count": c}
            for (t, p), c in confusion.most_common(15)
        ],
        "colour_confusions": [
            {"true": t, "predicted": p, "count": c}
            for (t, p), c in colour_confusion.most_common(10)
        ],
        "per_image": per_image,
    }
    return result


def markdown(results: dict[str, Any]) -> str:
    lines = ["# Recognition evaluation", "", f"Generated: {results['timestamp']}", ""]
    for subset, r in results["subsets"].items():
        lines += [
            f"## {subset}",
            "",
            f"- images: {r['images']}, GT targets: {r['gt_targets']}, mean parts/image: {r['parts_per_image_mean']:.1f}",
            f"- detection recall: {r['detection_recall']:.4f}",
            f"- detection precision: {r['detection_precision']:.4f}",
            f"- raw counts: matched targets {r['raw']['matched_targets']}, detections {r['raw']['detections']}, counted false positives {r['raw']['counted_false_positives']}, unmatched/distractor other {r['raw']['unmatched_or_distractor_other']}, unmatched/distractor catalogue {r['raw']['unmatched_or_distractor_catalogue']}",
            f"- shape top-1 matched: {r['shape_top1_matched']:.4f}",
            f"- shape top-3 matched: {r['shape_top3_matched']:.4f}",
            f"- correct inventory rate: {r.get('correct_inventory_rate', 0.0):.4f} ({r['raw']['shape_top1_hits']}/{r['gt_targets']})",
            f"- confident correct inventory rate: {r.get('confident_correct_inventory_rate', 0.0):.4f} ({r['confident_correct']}/{r['gt_targets']})",
            f"- colour accuracy matched: {r['colour_accuracy_matched']:.4f}",
            f"- uncertain share: {r['uncertain_share']:.4f}",
            f"- top-1 among non-uncertain matched: {r['top1_nonuncertain_matched']:.4f}",
            f"- confident precision: {r['confident_precision']:.4f} ({r['confident_correct']}/{r['confident_total']})",
            f"- wrong inventory count (all / confident): {r.get('wrong_inventory_all', 0)} / {r.get('wrong_inventory_confident', 0)}",
            f"- seconds/image mean: {r['seconds_per_image_mean']:.3f}, max: {r['seconds_per_image_max']:.3f}",
            "",
            "Top confusions:",
        ]
        for c in r["confusions"]:
            lines.append(f"- {c['true']} → {c['predicted']}: {c['count']}")
        if r.get("colour_confusions"):
            lines.append("Top colour confusions:")
            for c in r["colour_confusions"][:5]:
                lines.append(f"- colour {c['true']} → {c['predicted']}: {c['count']}")
        lines.append("")
        lines.append("Per-image: image, targets, detections, matched targets, total seconds")
        for im in r.get("per_image", []):
            lines.append(
                f"- {im['image']}: targets {im['targets']}, detections {im['detections']}, "
                f"matches {im['matches']}, total_s {im['timings']['total_s']:.3f}"
            )
        lines.append("")
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", default="data/synth")
    parser.add_argument("--out", default="eval/results")
    parser.add_argument("--weights", default="api/artifacts")
    parser.add_argument("--limit", type=int, default=0, help="debug only; full eval uses all images")
    parser.add_argument("--offset", type=int, default=0, help="optional shard offset for parallel evaluation")
    parser.add_argument("--stride", type=int, default=1, help="optional shard stride for parallel evaluation")
    parser.add_argument("--sets", nargs="+", default=["test-spread", "test-crowded"])
    parser.add_argument("--max-side", type=int, default=0, help="downscale like the web client (0 = native size)")
    parser.add_argument("--classes", default=None, help="JSON with a 'classes' list; score only these parts, the rest is other")
    parser.add_argument("--tag", default="", help="suffix for the result file name")
    parser.add_argument("--dump-details", default="", help="optional JSONL path for per-matched-target details")
    parser.add_argument("--remove-shadows", action="store_true", help="enable shadow trimming in segmenter")
    parser.add_argument("--merge-fragments", action="store_true", help="enable fragment merging & clutter filtering in segmenter")
    args = parser.parse_args()
    root = Path(".").resolve()
    data = root / args.data
    missing = [data / f"READY-{s}" for s in args.sets if not (data / f"READY-{s}").exists()]
    if missing:
        raise SystemExit(f"held-out data not ready; missing: {', '.join(str(x) for x in missing)}")
    parts = load_parts(root)
    shape = ShapeClassifier(root, weights=args.weights)
    seg_cfg = dict(getattr(shape, "segmentation_config", {}) or {})
    rm_sh = bool(args.remove_shadows or seg_cfg.get("remove_shadows", False))
    mg_fr = bool(args.merge_fragments or seg_cfg.get("merge_fragments", False))
    segmenter = BrickSegmenter(
        remove_shadows=rm_sh,
        merge_fragments=mg_fr,
        contour_config=seg_cfg.get("contour_config"),
    )
    colour = ColourMatcher(root)
    classes = set(json.loads(Path(args.classes).read_text(encoding="utf-8"))["classes"]) if args.classes else None
    results: dict[str, Any] = {
        "timestamp": datetime.now().isoformat(timespec="seconds"),
        "data": args.data,
        "weights": args.weights,
        "max_side": args.max_side,
        "classes": sorted(classes) if classes else None,
        "offset": args.offset,
        "stride": args.stride,
        "subsets": {},
    }
    all_details: list[dict[str, Any]] | None = [] if args.dump_details else None
    for subset in args.sets:
        rows = load_scene(data / subset, parts, subset)
        if args.stride > 1 or args.offset:
            rows = rows[args.offset :: args.stride]
        if args.limit:
            rows = rows[: args.limit]
        print(f"[eval] {subset}: {len(rows)} images", flush=True)
        results["subsets"][subset] = evaluate_subset(rows, segmenter, shape, colour, parts, subset, args.max_side, classes, all_details)
        r = results["subsets"][subset]
        print(
            f"[eval] {subset}: recall={r['detection_recall']:.3f} top3={r['shape_top3_matched']:.3f} "
            f"confident={r['confident_precision']:.3f} colour={r['colour_accuracy_matched']:.3f} "
            f"mean_s={r['seconds_per_image_mean']:.2f}",
            flush=True,
        )
    outdir = root / args.out
    outdir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    json_path = outdir / f"{stamp}{('-' + args.tag) if args.tag else ''}.json"
    json_path.write_text(json.dumps(results, indent=2), encoding="utf-8")
    md = markdown(results)
    md_path = outdir / (f"{stamp}-{args.tag}.md" if args.tag else "latest.md")
    md_path.write_text(md, encoding="utf-8")
    if all_details is not None:
        dp = Path(args.dump_details)
        dp.parent.mkdir(parents=True, exist_ok=True)
        dp.write_text("\n".join(json.dumps(x) for x in all_details) + ("\n" if all_details else ""), encoding="utf-8")
    print(f"[eval] wrote {json_path} and {md_path}")


if __name__ == "__main__":
    main()
