"""Single-process timing of the full /recognize pipeline at a given upload size.

One fresh process per (image, max side): loads models, runs one warm-up pass, then times
`--repeat` passes. Peak memory = process max RSS (ru_maxrss) and the MPS driver allocation.

    python eval/speed_v2.py photos/real/01_spread_on_towel.jpg --max-side 2048 --weights weights/shape
"""

from __future__ import annotations

import argparse
import json
import resource
import sys
import time
from pathlib import Path

import torch
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from api.colour import ColourMatcher
from api.segment import BrickSegmenter
from api.shape import ShapeClassifier
from eval.run_eval import pipeline_recognize, prepare_upload


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("image")
    ap.add_argument("--max-side", type=int, default=2048)
    ap.add_argument("--weights", default="api/artifacts")
    ap.add_argument("--repeat", type=int, default=1)
    ap.add_argument("--out", default=None, help="append one JSON line here")
    args = ap.parse_args()
    root = Path(".").resolve()
    shape = ShapeClassifier(root, weights=args.weights)
    seg_cfg = dict(getattr(shape, "segmentation_config", {}) or {})
    seg = BrickSegmenter(
        remove_shadows=bool(seg_cfg.get("remove_shadows", False)),
        merge_fragments=bool(seg_cfg.get("merge_fragments", False)),
        contour_config=seg_cfg.get("contour_config"),
    )
    colour = ColourMatcher(root)
    src = Image.open(args.image).convert("RGB")
    img = prepare_upload(src, args.max_side)
    pipeline_recognize(img, seg, shape, colour)  # warm-up (MPS kernels)
    runs = []
    for _ in range(args.repeat):
        t0 = time.perf_counter()
        dets, timing, crowded = pipeline_recognize(img, seg, shape, colour)
        runs.append({"total_s": round(time.perf_counter() - t0, 2), "segment_s": round(timing["segment_s"], 2), "classify_s": round(timing["classify_s"], 2), "detections": len(dets)})
    rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1e9  # bytes on macOS
    mps = torch.mps.driver_allocated_memory() / 1e9 if torch.backends.mps.is_available() else 0.0
    row = {
        "image": args.image,
        "source_size": list(src.size),
        "upload_size": list(img.size),
        "max_side": args.max_side,
        "weights": args.weights,
        "runs": runs,
        "peak_rss_gb": round(rss, 2),
        "mps_driver_gb_end": round(mps, 2),
        "time": time.strftime("%Y-%m-%dT%H:%M:%S"),
    }
    print(json.dumps(row), flush=True)
    if args.out:
        with open(args.out, "a", encoding="utf-8") as f:
            f.write(json.dumps(row) + "\n")


if __name__ == "__main__":
    main()
