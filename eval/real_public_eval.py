"""Evaluate the recogniser on the Gdańsk public real-photo datasets (M6 items 3 and 4).

single : "Images of LEGO bricks" test side (eval/real_public.py SPLIT.json). Shape
         classification only: one mask per photo from eval/real_public.brick_mask, then the
         same ShapeClassifier + public_detection path as /recognize. All target-class test
         photos + a fixed random sample of `--max-other` "other" test photos.
tagged : "Tagged images with LEGO bricks" photos (PASCAL VOC boxes). Full pipeline
         (segmentation + classification); detection recall / precision at box IoU >= 0.5,
         where a detection's box is its mask's bounding box. Fixed-seed random sample.

    python eval/real_public_eval.py single --weights weights/shape --max-side 2048 --tag new
    python eval/real_public_eval.py tagged --weights weights/shape --max-side 2048 --count 300 --tag new
"""

from __future__ import annotations

import argparse
import json
import random
import sys
import time
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from api.colour import ColourMatcher
from api.segment import BrickSegmenter
from api.server import public_detection
from api.shape import OTHER, ShapeClassifier
from eval.real_public import DATA, TARGETS, cached_brick_mask, load_split
from eval.run_eval import pipeline_recognize, prepare_upload

SEED = 20261128


def restricted(part: str) -> str:
    return part if part in TARGETS else OTHER


def run_single(args: argparse.Namespace) -> dict[str, Any]:
    rows = load_split("test", args.max_other, seed=SEED)
    if args.limit:
        random.Random(SEED).shuffle(rows)
        rows = rows[: args.limit]
    shape = ShapeClassifier(".", weights=args.weights)
    n_t = top1 = top3 = 0
    n_o = other_fa = other_fa_conf = 0
    target_wrong_cat = 0
    uncertain = conf_total = conf_correct = 0
    per_class: dict[str, list[int]] = {}
    confusion: Counter[tuple[str, str]] = Counter()
    t0 = time.perf_counter()
    for i, (path, cls, group) in enumerate(rows):
        img = prepare_upload(Image.open(DATA / "images" / path).convert("RGB"), args.max_side)
        arr = np.asarray(img)
        # same mask for every configuration: computed once at stored resolution, resized to the upload
        mask = cached_brick_mask(path, arr)
        ys, xs = np.nonzero(mask)
        bbox = [int(xs.min()), int(ys.min()), int(xs.max() - xs.min() + 1), int(ys.max() - ys.min() + 1)]
        det = {"id": "d1", "bbox": bbox, "polygon": [], "mask": mask, "area": int(mask.sum()), "feature": {}, "mask_score": 1.0}
        shape.classify_detections(img, [det])
        pub = public_detection(det)
        pred = restricted(str(pub["part"]))
        cands = [restricted(str(c["part"])) for c in pub["candidates"]]
        unc = bool(pub["uncertain"])
        confident = (not unc) and pred != OTHER
        uncertain += int(unc)
        if confident:
            conf_total += 1
            conf_correct += int(pred == cls)
        if cls == OTHER:
            n_o += 1
            other_fa += int(pred != OTHER)
            other_fa_conf += int(confident)
        else:
            n_t += 1
            ok1 = pred == cls
            top1 += int(ok1)
            top3 += int(cls in cands[:3])
            pc = per_class.setdefault(cls, [0, 0])
            pc[0] += int(ok1)
            pc[1] += 1
            if not ok1:
                confusion[(cls, pred)] += 1
                if pred != OTHER:
                    target_wrong_cat += 1
        if (i + 1) % 250 == 0:
            print(f"[single] {i + 1}/{len(rows)} top1={top1 / max(1, n_t):.3f} other_fa={other_fa / max(1, n_o):.3f}", flush=True)
    return {
        "set": "gdansk-single-test",
        "images": len(rows),
        "target_photos": n_t,
        "other_photos": n_o,
        "top1": top1 / max(1, n_t),
        "top3": top3 / max(1, n_t),
        "correct_inventory_rate": top1 / max(1, n_t),
        "confident_correct_inventory_rate": conf_correct / max(1, n_t),
        "other_false_accept_rate": other_fa / max(1, n_o),
        "other_confident_false_accept_rate": other_fa_conf / max(1, n_o),
        "uncertain_share": uncertain / max(1, len(rows)),
        "confident_precision": conf_correct / max(1, conf_total),
        "confident_total": conf_total,
        "confident_correct": conf_correct,
        "wrong_inventory_all": other_fa + target_wrong_cat,
        "wrong_inventory_confident": conf_total - conf_correct,
        "per_class_top1": {c: {"correct": v[0], "n": v[1], "top1": v[0] / v[1]} for c, v in sorted(per_class.items())},
        "confusions": [{"true": a, "predicted": b, "count": c} for (a, b), c in confusion.most_common(20)],
        "seconds_total": time.perf_counter() - t0,
        "definitions": {
            "top1/top3": "target-class photos; prediction restricted to the 23 classes (any other part = other)",
            "other_false_accept_rate": "other photos predicted as one of the 23 classes (any confidence)",
            "other_confident_false_accept_rate": "other photos predicted as a 23-class part and not uncertain",
            "uncertain_share": "share of all photos marked uncertain (incl. rejected-as-other)",
            "confident_precision": "not uncertain and predicted a 23-class part: share correct (other photos count as wrong)",
        },
    }


def tagged_images() -> list[tuple[Path, Path]]:
    root = DATA / "tagged"
    out = []
    for xml in sorted(root.rglob("*.xml")):
        if "render" in xml.as_posix().lower():
            continue
        for ext in (".jpg", ".JPG", ".jpeg", ".png"):
            img = xml.with_suffix(ext)
            if img.exists():
                out.append((img, xml))
                break
    return out


def voc_boxes(xml: Path) -> tuple[list[list[float]], list[str], tuple[int, int]]:
    r = ET.parse(xml).getroot()
    size = r.find("size")
    w = int(float(size.findtext("width", "0"))) if size is not None else 0
    h = int(float(size.findtext("height", "0"))) if size is not None else 0
    boxes, names = [], []
    for o in r.findall("object"):
        bb = o.find("bndbox")
        if bb is None:
            continue
        boxes.append([float(bb.findtext(k, "0")) for k in ("xmin", "ymin", "xmax", "ymax")])
        names.append(str(o.findtext("name", "")))
    return boxes, names, (w, h)


def box_iou(a: list[float], b: list[float]) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    ua = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / max(1e-9, ua)


def run_tagged(args: argparse.Namespace) -> dict[str, Any]:
    items = tagged_images()
    rng = random.Random(SEED)
    rng.shuffle(items)
    items = items[: args.count]
    items = items[args.offset :: args.stride]
    shape = ShapeClassifier(".", weights=args.weights)
    seg_cfg = dict(getattr(shape, "segmentation_config", {}) or {})
    rm_sh = bool(getattr(args, "remove_shadows", False) or seg_cfg.get("remove_shadows", False))
    mg_fr = bool(getattr(args, "merge_fragments", False) or seg_cfg.get("merge_fragments", False))
    seg = BrickSegmenter(
        remove_shadows=rm_sh,
        merge_fragments=mg_fr,
        contour_config=seg_cfg.get("contour_config"),
    )
    colour = ColourMatcher(".")
    gt_total = tp = dets_total = 0
    per_image = []
    # one JSON line per finished image, so an interrupted run still has usable (random-subset) results
    partial = Path(args.out) / f"partial-gdansk-tagged-{args.tag or 'run'}-s{args.offset}of{args.stride}.jsonl"
    partial.parent.mkdir(parents=True, exist_ok=True)
    done = {}
    if partial.exists():
        for line in partial.read_text().splitlines():
            if line.strip():
                r = json.loads(line)
                done[r["image"]] = r
    for i, (img_path, xml) in enumerate(items):
        rel = img_path.relative_to(DATA).as_posix()
        if rel in done:
            r = done[rel]
            per_image.append(r)
            gt_total += r["gt"]
            tp += r["matched"]
            dets_total += r["detections"]
            continue
        boxes, names, (w0, h0) = voc_boxes(xml)
        src = Image.open(img_path)
        from PIL import ImageOps

        src = ImageOps.exif_transpose(src).convert("RGB")
        img = prepare_upload(src, args.max_side)
        # VOC boxes are in the stored image's pixel frame; scale them to the upload
        sx = img.width / (w0 or src.width)
        sy = img.height / (h0 or src.height)
        if w0 and h0 and (w0, h0) != src.size and (h0, w0) == src.size:
            # annotation made on the un-rotated frame: undo exif rotation instead
            src = Image.open(img_path).convert("RGB")
            img = prepare_upload(src, args.max_side)
            sx, sy = img.width / w0, img.height / h0
        gts = [[b[0] * sx, b[1] * sy, b[2] * sx, b[3] * sy] for b in boxes]
        detections, timing, _ = pipeline_recognize(img, seg, shape, colour)
        dboxes = [[d["bbox"][0], d["bbox"][1], d["bbox"][0] + d["bbox"][2], d["bbox"][1] + d["bbox"][3]] for d in detections]
        cand = sorted(((box_iou(db, gb), di, gi) for di, db in enumerate(dboxes) for gi, gb in enumerate(gts)), reverse=True)
        ud, ug, m = set(), set(), 0
        for iou, di, gi in cand:
            if iou < 0.5:
                break
            if di in ud or gi in ug:
                continue
            ud.add(di)
            ug.add(gi)
            m += 1
        gt_total += len(gts)
        tp += m
        dets_total += len(dboxes)
        pubs = [public_detection(d) for d in detections]
        labels = [restricted(str(p["part"])) for p in pubs]
        unmatched_cat = sum(1 for di, lab in enumerate(labels) if di not in ud and lab != OTHER)
        unmatched_conf = sum(1 for di, (lab, p) in enumerate(zip(labels, pubs)) if di not in ud and lab != OTHER and not p["uncertain"])
        row = {"image": rel, "size": list(img.size), "gt": len(gts), "detections": len(dboxes), "matched": m, "unmatched_catalogue": unmatched_cat, "unmatched_confident": unmatched_conf, "timings": timing}
        per_image.append(row)
        with partial.open("a", encoding="utf-8") as f:
            f.write(json.dumps(row) + "\n")
        print(f"[tagged] {i + 1}/{len(items)} {img_path.name} gt={len(gts)} det={len(dboxes)} match={m} t={timing['total_s']:.1f}s", flush=True)
    secs = [p["timings"]["total_s"] for p in per_image]
    return {
        "set": "gdansk-tagged-photos",
        "images": len(items),
        "gt_boxes": gt_total,
        "detections": dets_total,
        "matched": tp,
        "detection_recall": tp / max(1, gt_total),
        "detection_precision": tp / max(1, dets_total),
        "detection_precision_run_eval_style": tp / max(1, tp + sum(p.get("unmatched_catalogue", 0) for p in per_image)),
        "unmatched_catalogue": sum(p.get("unmatched_catalogue", 0) for p in per_image),
        "unmatched_confident": sum(p.get("unmatched_confident", 0) for p in per_image),
        "seconds_per_image_mean": float(np.mean(secs)) if secs else 0.0,
        "seconds_per_image_max": float(np.max(secs)) if secs else 0.0,
        "definition": "greedy one-to-one match at box IoU >= 0.5; detection box = bounding box of the segmentation mask; detection_precision counts every detection (incl. those labelled other); detection_precision_run_eval_style counts as false positives only unmatched detections labelled as one of the 23 classes (as eval/run_eval.py does for unmatched/distractor detections)",
        "per_image": per_image,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["single", "tagged"])
    ap.add_argument("--weights", default="api/artifacts")
    ap.add_argument("--max-side", type=int, default=2048)
    ap.add_argument("--max-other", type=int, default=2000)
    ap.add_argument("--count", type=int, default=300)
    ap.add_argument("--offset", type=int, default=0)
    ap.add_argument("--stride", type=int, default=1)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--tag", default="")
    ap.add_argument("--out", default="eval/results")
    ap.add_argument("--remove-shadows", action="store_true")
    ap.add_argument("--merge-fragments", action="store_true")
    args = ap.parse_args()
    res = run_single(args) if args.mode == "single" else run_tagged(args)
    res.update({"weights": args.weights, "max_side": args.max_side, "timestamp": datetime.now().isoformat(timespec="seconds"), "offset": args.offset, "stride": args.stride})
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    path = out / f"{datetime.now().strftime('%Y%m%d-%H%M%S')}-gdansk-{args.mode}{('-' + args.tag) if args.tag else ''}.json"
    path.write_text(json.dumps(res, indent=2), encoding="utf-8")
    print(json.dumps({k: v for k, v in res.items() if k not in ("per_image", "per_class_top1", "confusions")}, indent=1))
    print(f"wrote {path}")


if __name__ == "__main__":
    main()
