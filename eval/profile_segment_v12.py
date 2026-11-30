"""Diagnostic only: per-substep timing of BrickSegmenter.segment for the v12 candidate
(merge_fragments on) and the 8273 default (off). Wraps methods with timers inside this
process; no library or project code is modified.

Substeps: SAM image encoder (get_image_embeddings), SAM prompt decoder (model forward per
points batch), mask post-processing (post_process_masks + filter_masks), crop NMS / RLE
(post_process_for_mask_generation), other pipeline overhead per tile, then BrickSegmenter:
filter_items, nms, polygon_and_bbox, contour clean (merge), stud candidates, adaptive fine pass.
"""

from __future__ import annotations

import argparse
import functools
import json
import sys
import time
from collections import defaultdict
from pathlib import Path

import torch
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import api.contour_clean as cc
import api.measure as measure
from api.segment import BrickSegmenter

T: dict[str, float] = defaultdict(float)
N: dict[str, int] = defaultdict(int)


def sync() -> None:
    if torch.backends.mps.is_available():
        torch.mps.synchronize()


def timed(name, fn, gpu=False):
    @functools.wraps(fn)
    def w(*a, **k):
        if gpu:
            sync()
        t0 = time.perf_counter()
        r = fn(*a, **k)
        if gpu:
            sync()
        T[name] += time.perf_counter() - t0
        N[name] += 1
        return r
    return w


def instrument(seg: BrickSegmenter) -> None:
    pipe = seg.pipe
    model = pipe.model
    model.get_image_embeddings = timed("sam_image_encoder", model.get_image_embeddings, gpu=True)
    orig_forward = model.forward
    model.forward = timed("sam_prompt_decoder", orig_forward, gpu=True)
    ip = pipe.image_processor
    ip.post_process_masks = timed("sam_post_process_masks", ip.post_process_masks, gpu=True)
    ip.filter_masks = timed("sam_filter_masks", ip.filter_masks, gpu=True)
    ip.post_process_for_mask_generation = timed("sam_crop_nms_rle", ip.post_process_for_mask_generation)
    ip.generate_crop_boxes = timed("sam_preprocess_crop_boxes", ip.generate_crop_boxes)
    orig_call = pipe.__call__
    pipe_type = type(pipe)
    pipe_type.__call__ = timed("sam_pipeline_total", pipe_type.__call__)
    cls = BrickSegmenter
    raw = cls.__dict__
    cls.raw_masks = timed("raw_masks_total", raw["raw_masks"])
    cls.filter_items = timed("filter_items", raw["filter_items"])
    cls.nms = classmethod(timed("mask_nms", raw["nms"].__func__))
    cls.polygon_and_bbox = staticmethod(timed("polygon_and_bbox", raw["polygon_and_bbox"].__func__))
    cc.merge_same_brick_fragments = timed("contour_merge_fragments", cc.merge_same_brick_fragments)
    cc.filter_background_clutter = timed("contour_bg_clutter", cc.filter_background_clutter)
    measure.extract_stud_candidates = timed("stud_candidates", measure.extract_stud_candidates)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("images", nargs="+")
    ap.add_argument("--merge-fragments", action="store_true")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    seg = BrickSegmenter(merge_fragments=args.merge_fragments)
    instrument(seg)
    seg.segment(Image.open(ROOT / "data/synth-bl/train-spread/img/000000.jpg").convert("RGB"))  # warm-up
    rows = []
    for p in args.images:
        T.clear()
        N.clear()
        img = Image.open(p).convert("RGB")
        if max(img.size) > 2048:
            img.thumbnail((2048, 2048), Image.Resampling.LANCZOS)
        t0 = time.perf_counter()
        res = seg.segment(img)
        total = time.perf_counter() - t0
        row = {
            "image": p, "size": list(img.size), "merge_fragments": args.merge_fragments,
            "segment_total_s": round(total, 2), "detections": len(res.detections),
            "fine_pass": "adaptive_first_pass_s" in res.settings,
            "first_pass_s": round(res.settings.get("adaptive_first_pass_s", total), 2),
            "grid": res.settings.get("grid"),
            "substeps_s": {k: round(v, 2) for k, v in sorted(T.items(), key=lambda x: -x[1])},
            "calls": dict(N),
        }
        rows.append(row)
        print(json.dumps(row), flush=True)
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(json.dumps(rows, indent=2))


if __name__ == "__main__":
    main()
