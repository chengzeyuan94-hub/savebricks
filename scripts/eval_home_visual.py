"""Run a recogniser configuration on the 6 test-only data/real-home/img2048 photos.

Generates overlays and detection counts in evidence/recog-v3/ without computing accuracy
(per Step 4 rules when data/real-home annotations are not yet delivered).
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


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--weights", required=True)
    ap.add_argument("--tag", required=True)
    ap.add_argument("--max-side", type=int, default=2048)
    ap.add_argument("--photos-dir", default="data/real-home/img2048")
    ap.add_argument("--out", default="evidence/recog-v3/real-home")
    args = ap.parse_args()
    classes = set(json.loads(Path("catalog/classes-23.json").read_text())["classes"])
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    parts = load_parts(".")
    colour = ColourMatcher(".")
    shape = ShapeClassifier(".", weights=args.weights)
    seg_cfg = dict(getattr(shape, "segmentation_config", {}) or {})
    seg = BrickSegmenter(
        remove_shadows=bool(seg_cfg.get("remove_shadows", False)),
        merge_fragments=bool(seg_cfg.get("merge_fragments", False)),
        contour_config=seg_cfg.get("contour_config"),
    )
    summary: dict[str, object] = {"weights": args.weights, "max_side": args.max_side, "version": VERSION, "photos": {}}
    for path in sorted(Path(args.photos_dir).glob("IMG_*.jpg")):
        key = path.stem
        image = prepare_upload(Image.open(path).convert("RGB"), args.max_side)
        t0 = time.perf_counter()
        res = seg.segment(image)
        t1 = time.perf_counter()
        meta_cls = shape.classify_detections(image, res.detections)
        colour.analyse(image, res.detections)
        total = time.perf_counter() - t0
        public = [public_detection(d) for d in res.detections]
        for p in public:
            if p["part"] not in classes:
                p["part"] = OTHER
        for d, p in zip(res.detections, public):
            d["public"] = p
        annotate(image, res.detections, parts, colour.catalogue_rgb, out / f"overlay-{key}-{args.tag}.png")
        (out / f"recognize-{key}-{args.tag}.json").write_text(
            json.dumps({"image": {"width": image.width, "height": image.height}, "detections": public}, indent=1),
            encoding="utf-8",
        )
        n_other = sum(p["part"] == OTHER for p in public)
        n_unc = sum(bool(p["uncertain"]) and p["part"] != OTHER for p in public)
        n_conf = sum((not p["uncertain"]) and p["part"] != OTHER for p in public)
        row = {
            "image": str(path),
            "size": [image.width, image.height],
            "detections": len(public),
            "other": n_other,
            "uncertain": n_unc,
            "confident": n_conf,
            "confident_parts": sorted({p["part"] for p in public if (not p["uncertain"]) and p["part"] != OTHER}),
            "scale": meta_cls.get("measurement") or meta_cls.get("scale"),
            "clean_stats": res.settings.get("clean_stats", {}),
            "segment_s": round(res.elapsed_s, 2),
            "classify_s": round(time.perf_counter() - t1, 2),
            "total_s": round(total, 2),
        }
        summary["photos"][key] = row
        print(key, json.dumps(row, ensure_ascii=False), flush=True)
    (out / f"counts-{args.tag}.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
