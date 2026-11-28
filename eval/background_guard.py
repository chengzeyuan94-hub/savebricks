"""Paired SAM recognition evaluation on train-held-out legacy scenes and new background challenges.

Run "cache" from a frozen baseline code snapshot, then "score" from frozen candidate code.
Use the same --cache path and identical --weights. Baseline .pkl files contain trusted local
per-scene SAM masks and DINO embeddings; never load a cache from an external source.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import os
import pickle
import random
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import cv2
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from api.colour import ColourMatcher
from api.segment import BrickSegmenter
from api.server import public_detection
from api.shape import ShapeClassifier, load_parts
from eval.run_eval import build_gt, id_map_array, match_detections, prepare_upload, _seg_cached
from eval.tune_pipeline_val import validation_images


def rows_for(partition, challenge):
    if partition == "challenge":
        return [(p.parent.parent.name, p.parent.parent, p.stem) for p in sorted(challenge.glob("*/meta/*.json"))]
    groups = validation_images("catalog/classes-23.json", 2500, 8000, 1600, .28)
    chosen, remaining = [], []
    for key, group in groups.items():
        sample = random.Random(20261128).sample(group, min(30, len(group)))
        chosen.extend((key, sd, stem) for sd, stem in sample)
        remaining.extend((key, sd, stem) for sd, stem in group if (sd, stem) not in set(sample))
    return {"legacy120": chosen, "legacy-rest": remaining, "legacy": chosen + remaining}[partition]


def packed_mask(det):
    row = {k: v for k, v in det.items() if k not in {"mask", "shape"}}
    mask = det["mask"]
    # The public box encloses the largest connected contour. Preserve every SAM
    # component, including disconnected islands outside that public box.
    x, y, w, h = cv2.boundingRect(mask.astype(np.uint8))
    row["_mask"] = (mask.shape, (x,y,w,h), np.packbits(mask[y:y+h, x:x+w].ravel()))
    return row


def unpack(row):
    shape, (x,y,w,h), bits = row["_mask"]
    item = {k: v for k, v in row.items() if k != "_mask"}
    mask = np.zeros(shape, bool)
    mask[y:y+h, x:x+w] = np.unpackbits(bits, count=w*h).reshape(h, w)
    item["mask"] = mask
    return item


def crop_key(crop):
    return hashlib.sha256(crop.tobytes() + repr(crop.shape).encode()).digest()


def counters(dets, labels, infos, classes):
    matched, _ = match_detections(dets, labels, infos)
    counts = Counter(images=1, gt=sum(g["target"] for g in infos), detections=len(dets), matched=0,
                     wrong_conf=0, background_fp=0, batch_background_fp=0, batch_any_background=0)
    for i, d in enumerate(dets):
        public = d["_public"]
        truth = infos[matched[i]] if i in matched else None
        target = truth if truth and truth["target"] else None
        counts["matched"] += int(target is not None)
        part = public["part"]
        if not public["uncertain"] and part in classes and (not target or part != target["part"]):
            counts["wrong_conf"] += 1
        mask = d["mask"]
        n = int(mask.sum())
        if n and 2 * np.count_nonzero(labels[mask] < 0) > n:
            counts["background_fp"] += 1
            first = (public["candidates"] or [{}])[0]
            score = first.get("score", 0)
            batch = first.get("part") not in {None, "other"} and np.isfinite(score) and score >= .05
            counts["batch_background_fp"] += int(batch and public["uncertain"])
            counts["batch_any_background"] += int(batch)
    return counts


def dense_gt(scene, meta, classes, size):
    """Same matching labels/areas as build_gt, without N full-image boolean copies."""
    ids = id_map_array(scene["inst"])
    if ids.shape != (size[1], size[0]):
        ids = np.asarray(Image.fromarray(ids.astype(np.int32)).resize(size, Image.NEAREST))
    visible_ids, inverse, areas = np.unique(ids, return_inverse=True, return_counts=True)
    label_of = np.full(len(visible_ids), -1, dtype=np.int32)
    infos = []
    for i, instance in enumerate(meta["instances"]):
        iid = int(instance["id"])
        pos = int(np.searchsorted(visible_ids, iid))
        visible = pos < len(visible_ids) and visible_ids[pos] == iid
        area = int(areas[pos]) if visible else 0
        if visible:
            label_of[pos] = i
        part = str(instance.get("part", ""))
        target = part in classes and area > 0 and (scene["subset"] == "test-spread"
            or float(instance.get("visible_frac", 0)) >= .6)
        infos.append({"index":i, "instance_id":iid, "area":area, "part":part, "target":target})
    return label_of[inverse].reshape(ids.shape), infos


def image_inputs(sd, stem, class_parts):
    image = prepare_upload(Image.open(sd / "img" / (stem+".jpg")).convert("RGB"), 2048)
    mp = sd / "meta" / (stem+".json")
    kind = "test-crowded" if "crowded" in sd.name else "test-spread"
    # Challenge domain names describe the surface; source density is carried by metadata.
    meta = json.loads(mp.read_text())
    kind = meta.get("guard_subset", kind)
    scene = {"meta_path": mp, "inst": sd/"inst"/(stem+".png"), "subset": kind}
    if len(meta.get("instances", [])) > 200:
        return image, *dense_gt(scene, meta, class_parts, image.size)
    return image, *build_gt(scene, class_parts, image.size)


def save_row(path, obj):
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(pickle.dumps(obj, protocol=pickle.HIGHEST_PROTOCOL))
    tmp.replace(path)


def segmentation(image, seg, legacy_cache):
    # Read shared old segmentation caches without mutating them. New sampling only writes
    # our compact bbox-local file after prediction; large full-image bitmasks are disposable.
    settings = (seg.model_id, seg.points_per_crop, seg.grid_cols, seg.grid_rows, seg.overlap,
                seg.pred_iou_thresh, seg.stability_score_thresh, seg.tile_target)
    key = hashlib.sha1(np.asarray(image).tobytes() + repr(settings).encode()).hexdigest()
    if (legacy_cache / (key + ".pkl")).is_file():
        os.environ["SEG_CACHE"] = str(legacy_cache)
        return _seg_cached(image, seg)[0]
    return seg.segment(image)


FALLBACK = ("context-combined", "review-head", "review-only")


def fallback_scores(image, saved, labels, infos, classes, shape, colour, head, modes):
    from api.background import filter_background
    from api.dense_surface import filter_dense_surface
    from api.detection_payload import public_detection as candidate_payload

    proposals = [unpack(row) for row in saved["dets"]]
    kept, _ = filter_background(image, proposals)
    kept, _ = filter_dense_surface(image, proposals, kept)
    hard = {d["id"] for d in kept}
    risks = {d["id"] for d in proposals if d.get("background_risk") or d["id"] not in hard}
    nonbrick = set()
    if proposals and any(m != "review-only" for m in modes):
        scores = head.predict(np.asarray(image), proposals)
        nonbrick = {d["id"] for d, score in zip(proposals, scores) if score >= head.threshold}
    def restored(crops):
        return np.stack([saved["embeds"][crop_key(c)] for c in crops])
    shape.embed_crops = restored
    summaries = {}
    for mode in modes:
        selected = [dict(d) for d in proposals if (mode == "review-only" or d["id"] not in nonbrick)
                    and (mode != "context-combined" or d["id"] in hard)]
        for d in selected:
            d["background_risk"] = d["id"] in risks
        if mode == "review-head" and nonbrick:
            shape.classify_detections(image, selected)
            colour.analyse(image, selected)
            for d in selected:
                d["_public"] = candidate_payload(d)
        else:
            # These arms use the original whole-photo shape/colour context. The baseline
            # public confidence already includes colour penalties; apply only the risk
            # policy by calling the actual serializer without those penalties a second time.
            for d in selected:
                if d["background_risk"]:
                    prev = d["_public"]
                    proxy = SimpleNamespace(**{k:prev[k] for k in ("part","candidates","uncertain","confidence")})
                    d["_public"] = candidate_payload({**{k:prev[k] for k in ("id","bbox","polygon","colour","colour_candidates")},
                                                      "shape":proxy, "background_risk":True})
        summaries[mode] = dict(counters(selected, labels, infos, classes))
    return summaries


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("phase", choices=["cache","score","summary"])
    ap.add_argument("--partition", choices=["legacy120","legacy-rest","legacy","challenge"], default="legacy")
    ap.add_argument("--cache", type=Path, required=True)
    ap.add_argument("--challenge", type=Path)
    ap.add_argument("--legacy-cache", type=Path, default=Path(".tmp/seg-cache-val"))
    ap.add_argument("--weights", default="api/artifacts")
    ap.add_argument("--offset", type=int, default=0)
    ap.add_argument("--stride", type=int, default=1)
    ap.add_argument("--mode", choices=["gate","head","combined","dense-gate","dense-combined",*FALLBACK,"fallback-all"], default="gate")
    ap.add_argument("--wait-for-cache", action="store_true", help="score scenes as a concurrent baseline worker completes them")
    ap.add_argument("--output", type=Path, help="per-scene JSON report (required for summary)")
    args = ap.parse_args()
    if args.partition == "challenge" and (args.challenge is None or not args.challenge.is_dir()):
        ap.error("--partition challenge requires an existing --challenge directory")
    if args.phase == "summary" and args.output is None:
        ap.error("summary requires --output")
    if args.mode == "fallback-all" and args.phase != "score":
        ap.error("fallback-all is a score shortcut; summarize each mode independently")
    args.cache.mkdir(parents=True, exist_ok=True)
    rows = rows_for(args.partition, args.challenge)[args.offset::args.stride]
    if not rows:
        ap.error("the selected partition contains no scenes")
    classes = set(json.loads(Path("catalog/classes-23.json").read_text())["classes"])
    class_parts = {k: v for k, v in load_parts(".").items() if k in classes}
    if args.phase == "cache":
        segmenter = BrickSegmenter()
    if args.phase != "summary":
        shape = ShapeClassifier(".", weights=args.weights, device="cpu" if args.phase == "score" else None)
        colour = ColourMatcher(".")
        original_embed = shape.embed_crops
    if args.phase == "score":
        from api.detection_payload import public_detection as candidate_payload
        use_gate = args.mode != "head"
        use_dense = args.mode.startswith("dense-")
        use_head = args.mode in {"head","combined","dense-combined","review-head","context-combined","fallback-all"}
        if use_gate:
            from api.background import filter_background
        if use_dense:
            from api.dense_surface import filter_dense_surface
        if use_head:
            from api.nonbrick import NonBrickHead
            head = NonBrickHead.load(Path("."))
    records = []
    for index, (group, sd, stem) in enumerate(rows, 1):
        key = group.replace("/", "-") + "_" + stem
        cached = args.cache / (key + ".pkl")
        result = args.cache / (key + "_" + args.mode + ".json")
        if args.phase == "cache" and cached.exists():
            continue
        if args.phase == "score" and result.exists():
            continue
        if args.phase == "summary":
            records.append(json.loads(result.read_text()))
            continue
        if args.phase == "score" and args.wait_for_cache:
            while not cached.exists():
                time.sleep(2)
        image, labels, infos = image_inputs(sd, stem, class_parts)
        if args.phase == "cache":
            seg = segmentation(image, segmenter, args.legacy_cache)
            dets = seg.detections
            embeds = {}
            def save_embeddings(crops):
                features = original_embed(crops)
                embeds.update((crop_key(c), f) for c, f in zip(crops, features))
                return features
            shape.embed_crops = save_embeddings
            shape.classify_detections(image, dets)
            colour.analyse(image, dets)
            for d in dets:
                d["_public"] = public_detection(d)
            before = dict(counters(dets, labels, infos, classes))
            save_row(cached, {"dets":[packed_mask(d) for d in dets], "embeds":embeds, "before":before})
        else:
            file = pickle.loads(cached.read_bytes())
            if args.mode in FALLBACK or args.mode == "fallback-all":
                modes = FALLBACK if args.mode == "fallback-all" else (args.mode,)
                todo = [mode for mode in modes if not (args.cache / (key + "_" + mode + ".json")).exists()]
                if todo:
                    for mode, counts in fallback_scores(image, file, labels, infos, classes, shape, colour,
                                                         head if use_head else None, todo).items():
                        path = args.cache / (key + "_" + mode + ".json")
                        path.write_text(json.dumps({"group":group,"image":stem,"before":file["before"],"after":counts}))
                continue
            dets = [unpack(r) for r in file["dets"]]
            if use_gate:
                proposals = dets
                dets, _ = filter_background(image, dets)
            if use_dense:
                signature = [(d["id"], bool(d.get("background_risk"))) for d in dets]
                dets, _ = filter_dense_surface(image, proposals, dets)
                base_mode = args.mode.removeprefix("dense-")
                base_path = args.cache / (key + "_" + base_mode + ".json")
                if base_path.exists() and signature == [(d["id"], bool(d.get("background_risk"))) for d in dets]:
                    # Identical proposals and public risk flags imply identical downstream
                    # heads, classification votes and colours, including head rejection.
                    result.write_text(base_path.read_text())
                    continue
            if use_head and dets:
                scores = head.predict(np.asarray(image), dets)
                dets = [d for d, p in zip(dets, scores) if p < head.threshold]
            changed = len(dets) != len(file["dets"]) or any(d.get("background_risk") for d in dets)
            if changed:
                def restore_embeddings(crops):
                    return np.stack([file["embeds"][crop_key(c)] for c in crops])
                shape.embed_crops = restore_embeddings
                shape.classify_detections(image, dets)
                colour.analyse(image, dets)
                for d in dets:
                    d["_public"] = candidate_payload(d)
            counts = dict(counters(dets, labels, infos, classes))
            result.write_text(json.dumps({"group": group, "image": stem, "before": file["before"], "after": counts}))
        if index % 10 == 0 or index == len(rows):
            print(f"{args.phase} {index}/{len(rows)} {key}", flush=True)
    if args.phase == "summary":
        totals = defaultdict(lambda: {"before":Counter(), "after":Counter()})
        for r in records:
            for mode in ["before","after"]:
                totals[r["group"]][mode].update(r[mode])
        for pair in totals.values():
            for v in pair.values():
                v["det_recall"] = v["matched"]/max(1,v["gt"])
                v["background_fp_per_image"] = v["background_fp"]/v["images"]
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps({"mode":args.mode, "results":totals, "scenes":records}, indent=2)+"\n")


if __name__ == "__main__":
    main()
