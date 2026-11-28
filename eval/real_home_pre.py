"""Run one recogniser configuration on the real-home photos (data/real-home/img2048).

    python eval/real_home_pre.py --weights api/artifacts --tag proto
    python eval/real_home_pre.py --weights weights/shape --tag new
    python eval/real_home_pre.py --weights weights/shape-pipethr --tag pipethr

Writes evidence/real-home/pred/<stem>-<tag>-<side>.json (public detections, parts outside the
23 classes mapped to "other") and overlay PNGs. These are labelling proposals and the
predictions scored by eval/real_home_eval.py.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from api.colour import ColourMatcher
from api.segment import VERSION, BrickSegmenter
from api.server import public_detection
from api.shape import OTHER, ShapeClassifier, load_parts
from eval.annotate_real import annotate
from eval.run_eval import prepare_upload

IMG_DIR = Path("data/real-home/img2048")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--weights", default="api/artifacts")
    ap.add_argument("--max-side", type=int, default=2048)
    ap.add_argument("--tag", required=True)
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--out", default="evidence/real-home/pred")
    args = ap.parse_args()
    classes = set(json.loads(Path("catalog/classes-23.json").read_text())["classes"])
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    parts = load_parts(".")
    colour = ColourMatcher(".")
    seg = BrickSegmenter()
    shape = ShapeClassifier(".", weights=args.weights)
    for path in sorted(IMG_DIR.glob("*.jpg")):
        if args.only and path.stem not in args.only:
            continue
        image = prepare_upload(Image.open(path).convert("RGB"), args.max_side)
        t0 = time.perf_counter()
        res = seg.segment(image)
        shape.classify_detections(image, res.detections)
        colour.analyse(image, res.detections)
        total = time.perf_counter() - t0
        public = [public_detection(d) for d in res.detections]
        for p in public:
            p["raw_part"] = p["part"]
            if p["part"] not in classes:
                p["part"] = OTHER
        for d, p in zip(res.detections, public):
            d["public"] = p
        key = f"{path.stem}-{args.tag}-{args.max_side}"
        annotate(image, res.detections, parts, colour.catalogue_rgb, out / f"overlay-{key}.png")
        payload = {
            "image": path.name,
            "size": [image.width, image.height],
            "weights": args.weights,
            "max_side": args.max_side,
            "segmenter": VERSION,
            "total_s": round(total, 2),
            "detections": public,
        }
        (out / f"{key}.json").write_text(json.dumps(payload, indent=1))
        n_known = sum(p["part"] != OTHER for p in public)
        print(f"{key}: {len(public)} det, {n_known} in-23, {total:.1f}s", flush=True)


if __name__ == "__main__":
    main()
