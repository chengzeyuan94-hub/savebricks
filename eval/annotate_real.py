"""Run the full recogniser on the three real photos and draw annotated overlays."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from api.colour import ColourMatcher
from api.segment import BrickSegmenter, VERSION
from api.server import public_detection
from api.shape import OTHER, ShapeClassifier, load_parts

PHOTOS = [
    ("01", Path("photos/real/01_spread_on_towel.jpg")),
    ("02", Path("photos/real/02_dense_heap_closeup.jpg")),
    ("03", Path("photos/real/03_bin_with_baseplates.jpg")),
]


def annotate(image: Image.Image, detections: list[dict[str, Any]], parts: dict[str, dict[str, Any]], colours: dict[int, tuple[int, int, int]], path: Path) -> None:
    arr = np.asarray(image.convert("RGB")).copy()
    out = arr.copy()
    for det in detections:
        pub = det["public"]
        pts = np.array(pub["polygon"], dtype=np.int32).reshape((-1, 1, 2))
        part = pub["part"]
        if part == OTHER:
            colour = np.array([150, 150, 150], dtype=np.float32)
            alpha = 0.10
            thickness = 1
        else:
            colour = np.array(colours.get(int(pub["colour"]), (255, 255, 0)), dtype=np.float32)
            alpha = 0.32 if not pub["uncertain"] else 0.16
            thickness = 2 if not pub["uncertain"] else 1
        mask = np.zeros(arr.shape[:2], dtype=np.uint8)
        cv2.fillPoly(mask, [pts], 1)
        m = mask.astype(bool)
        out[m] = ((1 - alpha) * arr[m] + alpha * colour).astype(np.uint8)
        cv2.polylines(out, [pts], True, tuple(int(x) for x in colour), thickness, cv2.LINE_AA)
        x, y, w, h = pub["bbox"]
        if part == OTHER:
            label = "other"
        else:
            name = parts.get(part, {}).get("name_en", part).replace("Brick ", "B").replace("Plate ", "P").replace("Tile ", "T")
            label = f"{name}/c{pub['colour']}"
            if pub["uncertain"]:
                label = "?" + label
        cv2.putText(out, label, (x, max(10, y - 2)), cv2.FONT_HERSHEY_SIMPLEX, 0.32, (255, 255, 255), 1, cv2.LINE_AA)
    cv2.imwrite(str(path), cv2.cvtColor(out, cv2.COLOR_RGB2BGR))


def main() -> None:
    parts = load_parts(".")
    colour_matcher = ColourMatcher(".")
    colours = colour_matcher.catalogue_rgb
    segmenter = BrickSegmenter()
    shape = ShapeClassifier(".")
    summary = []
    for key, path in PHOTOS:
        image = Image.open(path).convert("RGB")
        total0 = time.perf_counter()
        seg = segmenter.segment(image)
        classify0 = time.perf_counter()
        shape_info = shape.classify_detections(image, seg.detections)
        colour_matcher.analyse(image, seg.detections)
        classify_s = time.perf_counter() - classify0
        public = [public_detection(det) for det in seg.detections]
        response = {
            "image": {"width": image.width, "height": image.height},
            "detections": public,
            "crowded": bool(seg.crowded),
            "timings": {
                "segment_s": round(seg.elapsed_s, 3),
                "classify_s": round(classify_s, 3),
                "total_s": round(time.perf_counter() - total0, 3),
            },
            "version": VERSION,
        }
        Path(f"evidence/real/recognize-{key}.json").write_text(json.dumps(response, indent=2), encoding="utf-8")
        for det, pub in zip(seg.detections, public):
            det["public"] = pub
        overlay = Path(f"evidence/real/overlay-{key}.png")
        annotate(image, seg.detections, parts, colours, overlay)
        # Keep the earlier evidence naming as a compatibility copy.
        import shutil
        shutil.copyfile(overlay, Path(f"evidence/real/annotated-{key}.png"))
        counts = {
            "detections": len(public),
            "other": sum(p["part"] == OTHER for p in public),
            "uncertain": sum(p["uncertain"] for p in public),
            "timings": response["timings"],
            "shape_info": shape_info,
            "overlay": str(overlay),
        }
        summary.append((key, counts))
        print(key, json.dumps(counts), flush=True)
    Path("evidence/real/annotated-summary.json").write_text(json.dumps(dict(summary), indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
