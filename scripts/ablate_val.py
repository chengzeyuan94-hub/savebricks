"""Validation-only ablation harness for Steps 1, 2, and 3 (zero test images read).

Modes:
  cache   - populate RAW_MASK_CACHE on train-derived validation scenes (supports --offset/--stride)
  scale   - evaluate photo scale estimator error distribution vs GT px_per_stud
  ablate  - ablate each individual switch on cached validation scenes
"""

from __future__ import annotations

import argparse
import copy
import json
import os
import random
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from api.colour import ColourMatcher
from api.measure import estimate_photo_scale, extract_stud_candidates
from api.segment import BrickSegmenter
from api.shape import OTHER, ShapeClassifier, load_parts, rect_geometry, same_colour_ring
from eval.run_eval import _seg_cached, build_gt, match_detections, prepare_upload
from eval.tune_pipeline_val import validation_images


def val_scene_list(per_set: int) -> list[tuple[str, Path, str]]:
    val = validation_images("catalog/classes-23.json", 2500, 8000, 1600, 0.28)
    rows: list[tuple[str, Path, str]] = []
    for key, items in val.items():
        rnd = random.Random(20261128)
        sample = rnd.sample(items, min(per_set, len(items)))
        for setdir, stem in sample:
            rows.append((key, setdir, stem))
    return rows


def cmd_cache(args: argparse.Namespace) -> None:
    os.environ.setdefault("RAW_MASK_CACHE", ".tmp/raw-cache-val")
    rows = val_scene_list(args.per_set)[args.offset :: args.stride]
    seg = BrickSegmenter()
    print(f"[cache] {len(rows)} val scenes -> {os.environ['RAW_MASK_CACHE']}", flush=True)
    for i, (key, setdir, stem) in enumerate(rows, 1):
        t0 = time.perf_counter()
        img = prepare_upload(Image.open(setdir / "img" / f"{stem}.jpg").convert("RGB"), args.max_side)
        seg.segment(img)
        print(f"[cache] {i}/{len(rows)} {key} {stem} ({time.perf_counter()-t0:.1f}s)", flush=True)


def make_cpu_segmenter(remove_shadows: bool = False, merge_fragments: bool = False, contour_config: dict[str, Any] | None = None) -> BrickSegmenter:
    """Build a BrickSegmenter that uses RAW_MASK_CACHE without loading SAM2 onto GPU."""
    seg = BrickSegmenter(
        remove_shadows=remove_shadows,
        merge_fragments=merge_fragments,
        contour_config=contour_config,
        _pipe=None if os.environ.get("ABLATE_ALLOW_SAM") else "CACHED_ONLY",
    )
    return seg


_EMB_MEMO: dict[bytes, np.ndarray] = {}


def memo_embeddings(shape: ShapeClassifier) -> ShapeClassifier:
    """Memoise DINOv2 embeddings by crop bytes so configs sharing segmentation reuse them."""
    import hashlib

    orig = shape.embed_crops

    def embed(crops: list[np.ndarray]) -> np.ndarray:
        keys = [hashlib.sha1(c.tobytes() + repr(c.shape).encode()).digest() for c in crops]
        todo = [i for i, k in enumerate(keys) if k not in _EMB_MEMO]
        if todo:
            new = orig([crops[i] for i in todo])
            for i, e in zip(todo, new):
                _EMB_MEMO[keys[i]] = e
        return np.stack([_EMB_MEMO[k] for k in keys], axis=0) if keys else orig(crops)

    shape.embed_crops = embed  # type: ignore[method-assign]
    return shape


def cmd_scale(args: argparse.Namespace) -> None:
    os.environ.setdefault("RAW_MASK_CACHE", ".tmp/raw-cache-val")
    rows = val_scene_list(args.per_set)
    seg = make_cpu_segmenter()
    shape = ShapeClassifier(".", weights=args.weights)
    parts = load_parts(".")
    by_domain: dict[str, dict[str, Any]] = {}
    for key, setdir, stem in rows:
        domain = key.split("/")[0]
        bucket = by_domain.setdefault(domain, {"n": 0, "reliable": 0, "persp": 0, "err_const": [], "err_local": []})
        img = prepare_upload(Image.open(setdir / "img" / f"{stem}.jpg").convert("RGB"), args.max_side)
        res = seg.segment(img)
        dets = res.detections
        arr = np.asarray(img.convert("RGB"))
        # Run classifier without measurement rerank to get initial probs
        shape.scale_config["enabled"] = False
        shape.classify_detections(img, dets)
        valid_dets = [d for d in dets if "shape" in d]
        preds = [d["shape"] for d in valid_dets]
        rects = [rect_geometry(d["mask"].astype(bool)) for d in valid_dets]
        rings = []
        for d in valid_dets:
            r = same_colour_ring(arr, d["mask"].astype(bool))
            r["inside_same_colour_parent"] = bool(d.get("feature", {}).get("inside_same_colour_parent", False))
            rings.append(r)
        studs = []
        for vi, d in enumerate(valid_dets):
            for st in d.get("studs") or []:
                studs.append(dict(st, parent_idx=vi))
        ps_const = estimate_photo_scale(arr.shape[:2], valid_dets, rects, preds, parts, studs, rings, {"perspective": False})
        ps_persp = estimate_photo_scale(arr.shape[:2], valid_dets, rects, preds, parts, studs, rings, {"perspective": True})
        meta = json.loads((setdir / "meta" / f"{stem}.json").read_text(encoding="utf-8"))
        src_w = int(meta.get("width", img.width))
        scale_ratio = img.width / max(1, src_w)
        _cam = meta.get("camera", {})
        gt_scene_pps = float(_cam.get("px_per_stud") or (float(_cam["px_per_1x2"]) / 2.0 if "px_per_1x2" in _cam else 0.0)) * scale_ratio
        bucket["n"] += 1
        if ps_persp.reliable:
            bucket["reliable"] += 1
            if ps_persp.perspective_used:
                bucket["persp"] += 1
            for inst in meta.get("instances", []):
                ipps = float(inst.get("px_per_stud") or 0.0) * scale_ratio
                if ipps <= 1.0:
                    ipps = gt_scene_pps
                if ipps <= 1.0:
                    continue
                bb = inst.get("bbox")
                if not bb or len(bb) < 4:
                    continue
                cx = (bb[0] + bb[2] * 0.5) * scale_ratio
                cy = (bb[1] + bb[3] * 0.5) * scale_ratio
                ec = abs(ps_const.s0 - ipps) / ipps
                el = abs(ps_persp.at(cx, cy) - ipps) / ipps
                bucket.setdefault("signed_const", []).append((ps_const.s0 - ipps) / ipps)
                bucket["err_const"].append(ec)
                bucket["err_local"].append(el)
    out = {}
    for dom, b in by_domain.items():
        ec = np.array(b["err_const"], dtype=np.float64) if b["err_const"] else np.array([0.0])
        el = np.array(b["err_local"], dtype=np.float64) if b["err_local"] else np.array([0.0])
        out[dom] = {
            "scenes": b["n"],
            "reliable": b["reliable"],
            "reliable_rate": round(b["reliable"] / max(1, b["n"]), 4),
            "perspective_used": b["persp"],
            "const_med": round(float(np.median(ec)), 4),
            "const_p75": round(float(np.percentile(ec, 75)), 4),
            "const_p90": round(float(np.percentile(ec, 90)), 4),
            "local_med": round(float(np.median(el)), 4),
            "local_p75": round(float(np.percentile(el, 75)), 4),
            "local_p90": round(float(np.percentile(el, 90)), 4),
            "local_p95": round(float(np.percentile(el, 95)), 4),
            "const_signed_med": round(float(np.median(b.get("signed_const", [0.0]))), 4),
        }
    print(json.dumps(out, indent=2))


def eval_config(
    name: str,
    rows: list[tuple[str, Path, str]],
    max_side: int,
    shape: ShapeClassifier,
    classes: set[str],
    gt_parts: dict[str, dict[str, Any]],
    remove_shadows: bool = False,
    merge_fragments: bool = False,
    contour_config: dict[str, Any] | None = None,
) -> dict[str, Any]:
    seg = make_cpu_segmenter(remove_shadows=remove_shadows, merge_fragments=merge_fragments, contour_config=contour_config)
    buckets: dict[str, dict[str, int]] = {}
    black_gt = black_hit = 0
    for key, setdir, stem in rows:
        b = buckets.setdefault(
            key,
            {"gt": 0, "det": 0, "matched": 0, "top1": 0, "top3": 0, "conf_ok": 0, "conf_tot": 0, "wrong_all": 0, "wrong_conf": 0, "fp_cat": 0},
        )
        kind = "test-spread" if "spread" in key else "test-crowded"
        img = prepare_upload(Image.open(setdir / "img" / f"{stem}.jpg").convert("RGB"), max_side)
        res, _ = _seg_cached(img, seg)
        dets = res.detections
        shape.classify_detections(img, dets)
        scene = {"meta_path": setdir / "meta" / f"{stem}.json", "inst": setdir / "inst" / f"{stem}.png", "subset": kind}
        labels, infos = build_gt(scene, gt_parts, img.size)
        matches, _ = match_detections(dets, labels, infos)
        matched_g = set(matches.values())
        for gi, g in enumerate(infos):
            if g["target"]:
                b["gt"] += 1
                if int(g.get("colour", -1)) == 0:
                    black_gt += 1
                    if gi in matched_g:
                        black_hit += 1
        b["det"] += len(dets)
        for di, d in enumerate(dets):
            sp = d.get("shape")
            if sp is None:
                continue
            part = sp.part if sp.part in classes else OTHER
            unc = bool(sp.uncertain)
            gi = matches.get(di)
            if gi is not None and infos[gi]["target"]:
                truth = str(infos[gi]["part"])
                b["matched"] += 1
                cands = [str(c["part"]) for c in sp.candidates[:3]]
                if part == truth:
                    b["top1"] += 1
                elif part != OTHER:
                    b["wrong_all"] += 1
                if truth in cands:
                    b["top3"] += 1
                if not unc and part != OTHER:
                    b["conf_tot"] += 1
                    if part == truth:
                        b["conf_ok"] += 1
                    else:
                        b["wrong_conf"] += 1
            else:
                if part != OTHER:
                    b["fp_cat"] += 1
                    b["wrong_all"] += 1
                    if not unc:
                        b["conf_tot"] += 1
                        b["wrong_conf"] += 1
    summary: dict[str, Any] = {"name": name, "black_recall": round(black_hit / max(1, black_gt), 4), "black_gt": black_gt}
    for key, b in buckets.items():
        summary[key] = {
            "det_recall": round(b["matched"] / max(1, b["gt"]), 4),
            "det_prec": round(b["matched"] / max(1, b["matched"] + b["fp_cat"]), 4),
            "top1": round(b["top1"] / max(1, b["matched"]), 4),
            "top3": round(b["top3"] / max(1, b["matched"]), 4),
            "correct_inv": round(b["top1"] / max(1, b["gt"]), 4),
            "conf_inv": round(b["conf_ok"] / max(1, b["gt"]), 4),
            "conf_prec": round(b["conf_ok"] / max(1, b["conf_tot"]), 4),
            "wrong_all": b["wrong_all"],
            "wrong_conf": b["wrong_conf"],
        }
    return summary


def cmd_dump(args: argparse.Namespace) -> None:
    """Per-detection JSONL on validation scenes for one weights dir (+ optional JSON overrides)."""
    os.environ.setdefault("RAW_MASK_CACHE", ".tmp/raw-cache-val")
    os.environ.setdefault("SEG_CACHE", ".tmp/seg-cache-val")
    rows = val_scene_list(args.per_set)
    classes = set(json.loads(Path("catalog/classes-23.json").read_text())["classes"])
    parts = load_parts(".")
    gt_parts = {k: v for k, v in parts.items() if k in classes}
    sc = ShapeClassifier(".", weights=args.weights)
    over = json.loads(args.overrides) if args.overrides else {}
    for key, attr in (("scale_estimator", "scale_config"), ("measurement_rerank", "rerank_config"), ("top_down_ambiguity", "top_down_config"), ("agreement_confident", "agreement_config"), ("thresholds", "thresholds")):
        if key in over:
            setattr(sc, attr, dict(over[key]))
    seg = make_cpu_segmenter(remove_shadows=bool(over.get("remove_shadows")), merge_fragments=bool(over.get("merge_fragments")))
    out = open(args.out, "w", encoding="utf-8")
    for key, setdir, stem in rows:
        kind = "test-spread" if "spread" in key else "test-crowded"
        img = prepare_upload(Image.open(setdir / "img" / f"{stem}.jpg").convert("RGB"), args.max_side)
        res, _ = _seg_cached(img, seg)
        dets = res.detections
        sc.classify_detections(img, dets)
        scene = {"meta_path": setdir / "meta" / f"{stem}.json", "inst": setdir / "inst" / f"{stem}.png", "subset": kind}
        labels, infos = build_gt(scene, gt_parts, img.size)
        matches, _ = match_detections(dets, labels, infos)
        for di, d in enumerate(dets):
            sp = d.get("shape")
            if sp is None:
                continue
            gi = matches.get(di)
            truth = str(infos[gi]["part"]) if gi is not None and infos[gi]["target"] else (OTHER if gi is None else "nontarget")
            cats = sorted(((pid, p) for pid, p in sp.probs.items() if pid in classes), key=lambda x: -x[1])
            rec = {
                "set": key, "image": stem, "truth": truth, "pred": sp.part, "uncertain": bool(sp.uncertain),
                "other_prob": round(float(sp.other_prob), 4),
                "best_cat": cats[0][0] if cats else None, "best_cat_prob": round(float(cats[0][1]), 4) if cats else 0.0,
                "second_cat_prob": round(float(cats[1][1]), 4) if len(cats) > 1 else 0.0,
                "meas_ll": float(getattr(sp, "measurement_ll", 0.0) or 0.0),
                "meas_agrees": bool(getattr(sp, "measurement_agrees", False)),
                "oversized": bool(getattr(sp, "oversized", False)), "stud_reject": bool(getattr(sp, "stud_reject", False)),
                "geometry_confident": bool(getattr(sp, "geometry_confident", False)),
                "ambiguous": bool(getattr(sp, "ambiguous", False)), "top_down": bool(getattr(sp, "top_down_ambiguous", False)),
                "area": int(d.get("area", 0)),
            }
            out.write(json.dumps(rec) + "\n")
    out.close()
    print(f"[dump] wrote {args.out}", flush=True)


def cmd_ablate(args: argparse.Namespace) -> None:
    os.environ.setdefault("RAW_MASK_CACHE", ".tmp/raw-cache-val")
    os.environ.setdefault("SEG_CACHE", ".tmp/seg-cache-val")
    rows = val_scene_list(args.per_set)
    if args.only_bl:
        rows = [r for r in rows if r[0].startswith("synth-bl/")]
    classes = set(json.loads(Path("catalog/classes-23.json").read_text())["classes"])
    parts = load_parts(".")
    gt_parts = {k: v for k, v in parts.items() if k in classes}
    shape = memo_embeddings(ShapeClassifier(".", weights=args.weights))
    base_cfg = copy.deepcopy(shape.config)

    configs = [
        ("0_base", {}, False, False),
        ("1_scale_only", {"scale_estimator": {"enabled": True}}, False, False),
        ("1b_scale_const_rule_w050", {"scale_estimator": {"enabled": True, "perspective": False}, "measurement_rerank": {"enabled": True, "mode": "rule", "weight": 0.50}}, False, False),
        ("2_rerank_rule_w050_other25", {"scale_estimator": {"enabled": True}, "measurement_rerank": {"enabled": True, "mode": "rule", "weight": 0.50, "other_ll_base": -2.5}}, False, False),
        ("2_rerank_rule_w080", {"scale_estimator": {"enabled": True}, "measurement_rerank": {"enabled": True, "mode": "rule", "weight": 0.80}}, False, False),
        ("2_rerank_rule_w035", {"scale_estimator": {"enabled": True}, "measurement_rerank": {"enabled": True, "mode": "rule", "weight": 0.35}}, False, False),
        ("2_rerank_rule_w050", {"scale_estimator": {"enabled": True}, "measurement_rerank": {"enabled": True, "mode": "rule", "weight": 0.50}}, False, False),
        ("2_rerank_rule_w065", {"scale_estimator": {"enabled": True}, "measurement_rerank": {"enabled": True, "mode": "rule", "weight": 0.65}}, False, False),
        ("3_top_down_ambig", {"scale_estimator": {"enabled": True}, "measurement_rerank": {"enabled": True, "mode": "rule", "weight": 0.50}, "top_down_ambiguity": {"enabled": True}}, False, False),
        ("4_shadows_only", {}, True, False),
        ("5_merge_only", {}, False, True),
        ("6_shadows_and_merge", {}, True, True),
    ]
    for extra in [w for w in args.extra_weights.split(",") if w]:
        configs.append((f"w:{extra}", {"__weights__": extra}, None, None))
    if args.optb_weights and Path(args.optb_weights).exists():
        configs.append(("2b_rerank_head_optB", {"__weights__": args.optb_weights}, False, False))
        configs.append(("2c_head_optB_rule030", {"__weights__": args.optb_weights, "measurement_rerank": {"enabled": True, "mode": "head", "rule_weight": 0.30}}, False, False))

    if args.only:
        wanted = set(args.only.split(","))
        configs = [c for c in configs if c[0] in wanted]
    results = []
    for name, overrides, rm_sh, mg_fr in configs:
        if "__weights__" in overrides:
            sc = memo_embeddings(ShapeClassifier(".", weights=overrides["__weights__"]))
            if "measurement_rerank" in overrides:
                sc.rerank_config = dict(overrides["measurement_rerank"])
        else:
            sc = shape
            sc.scale_config = dict(overrides.get("scale_estimator", {"enabled": False}))
            sc.rerank_config = dict(overrides.get("measurement_rerank", {"enabled": False}))
            sc.top_down_config = dict(overrides.get("top_down_ambiguity", {"enabled": False}))
            sc.agreement_config = dict(overrides.get("agreement_confident", {"enabled": False}))
            sc.thresholds = dict(base_cfg.get("thresholds", {}))
        t0 = time.perf_counter()
        if rm_sh is None:
            seg_cfg = dict(getattr(sc, "segmentation_config", {}) or {})
            rm_sh = bool(seg_cfg.get("remove_shadows", False))
            mg_fr = bool(seg_cfg.get("merge_fragments", False))
        res = eval_config(name, rows, args.max_side, sc, classes, gt_parts, remove_shadows=rm_sh, merge_fragments=mg_fr)
        res["elapsed_s"] = round(time.perf_counter() - t0, 1)
        results.append(res)
        print(json.dumps(res), flush=True)
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(results, indent=2), encoding="utf-8")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["cache", "scale", "ablate", "dump"])
    ap.add_argument("--overrides", default="", help="JSON overrides for dump mode")
    ap.add_argument("--per-set", type=int, default=30)
    ap.add_argument("--max-side", type=int, default=2048)
    ap.add_argument("--weights", default="weights/shape")
    ap.add_argument("--optb-weights", default="")
    ap.add_argument("--extra-weights", default="", help="comma-separated weights dirs evaluated with their own config")
    ap.add_argument("--only-bl", action="store_true")
    ap.add_argument("--offset", type=int, default=0)
    ap.add_argument("--stride", type=int, default=1)
    ap.add_argument("--out", default="")
    ap.add_argument("--only", default="", help="comma-separated config names to run")
    args = ap.parse_args()
    if args.mode == "cache":
        cmd_cache(args)
    elif args.mode == "scale":
        cmd_scale(args)
    elif args.mode == "dump":
        cmd_dump(args)
    else:
        cmd_ablate(args)


if __name__ == "__main__":
    main()
