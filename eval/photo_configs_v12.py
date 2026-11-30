"""Run the bundled sample photos and the household IMG_7618–7623 through one recogniser
configuration in a single warm process, and save the full responses under .tmp/ (never
under evidence/, the photos are private). Numbers only are summarised elsewhere.

  default   = what 8273 runs: BrickSegmenter() + api/artifacts + colour, no foreground policy
  v12       = api.foreground_service v12-candidate path, weights/recog-v4 (all switches on)
  v12-strict= same, weights/recog-v4-strict

Uploads follow the web client: samples are sent unchanged (<=1024 px JPEG), household photos
use data/real-home/img2048 (long side 2048). These photos are only reported, never tuned on.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from api.colour import ColourMatcher
from api.foreground_pipeline import classify_foreground, policy_options, v12_service_options
from api.segment import BrickSegmenter
from api.server import public_detection
from api.shape import ShapeClassifier

PHOTOS = [
    ("sample-01", "web/public/samples/01.jpg"),
    ("sample-02", "web/public/samples/02.jpg"),
    ("sample-03", "web/public/samples/03.jpg"),
    *[(f"IMG_{n}", f"data/real-home/img2048/IMG_{n}.jpg") for n in range(7618, 7624)],
]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("config", choices=["default", "v12", "v12-strict"])
    ap.add_argument("--out", default=".tmp/v12-photos")
    args = ap.parse_args()
    out = ROOT / args.out / args.config
    out.mkdir(parents=True, exist_ok=True)
    colour = ColourMatcher(str(ROOT))
    if args.config == "default":
        seg = BrickSegmenter()
        shape = ShapeClassifier(str(ROOT))
        opts = None
        meta = {"weights": "api/artifacts", "merge_fragments": False, "policy": "none (api.server path)"}
    else:
        weights = "weights/recog-v4" if args.config == "v12" else "weights/recog-v4-strict"
        svc = v12_service_options(str(ROOT), overrides={"weights": weights})
        opts = policy_options("v12-candidate", str(ROOT), overrides={"weights": weights})
        seg = BrickSegmenter(merge_fragments=svc["merge_fragments"])
        shape = ShapeClassifier(str(ROOT), weights=weights)
        meta = {"weights": weights, "merge_fragments": svc["merge_fragments"], "fragment_guard": svc["fragment_guard"],
                "background_gate": svc["use_gate"], "nonbrick_head": svc["head_source"], "colour_review": svc["colour_review"]}

    def recognise(img: Image.Image) -> dict:
        t0 = time.perf_counter()
        s = seg.segment(img)
        if opts is None:
            t1 = time.perf_counter()
            shape.classify_detections(img, s.detections)
            colour.analyse(img, s.detections)
            resp = {"image": {"width": img.width, "height": img.height}, "detections": [public_detection(d) for d in s.detections],
                    "timings": {"segment_s": round(s.elapsed_s, 3), "classify_s": round(time.perf_counter() - t1, 3)}}
        else:
            resp = classify_foreground(img, s, shape, colour, **opts)
        resp["timings"]["total_s"] = round(time.perf_counter() - t0, 3)
        resp["timings"]["adaptive_fine_pass"] = "adaptive_first_pass_s" in (s.settings or {})
        return resp

    # warm-up on a photo outside the reported set (MPS kernels, lazy model parts)
    recognise(Image.open(ROOT / "data/synth-bl/train-spread/img/000000.jpg").convert("RGB"))
    summary = {"config": args.config, "meta": meta, "photos": {}}
    for name, rel in PHOTOS:
        path = ROOT / rel
        img = Image.open(path).convert("RGB")
        resp = recognise(img)
        (out / f"{name}.json").write_text(json.dumps(resp))
        dets = resp["detections"]
        conf = [d for d in dets if not d["uncertain"]]
        summary["photos"][name] = {
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "size": [img.width, img.height],
            "detections": len(dets),
            "confident": len(conf),
            "other": sum(d["part"] == "other" for d in dets),
            "uncertain_catalogue": sum(d["uncertain"] and d["part"] != "other" for d in dets),
            "timings": resp["timings"],
        }
        print(name, json.dumps(summary["photos"][name]), flush=True)
    (out / "summary.json").write_text(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
