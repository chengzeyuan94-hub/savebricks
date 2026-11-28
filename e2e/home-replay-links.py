"""Align saved masks with human instances. No recogniser, server or model is started."""
import json
import math
import sys

import numpy as np
from PIL import Image, ImageDraw

def pixels(item, size, scale):
    sx, sy = scale
    polygon = item.get("polygon")
    canvas = Image.new("1", size)
    if polygon:
        if len(polygon) < 3 or any(len(p) != 2 or not all(math.isfinite(v) for v in p) for p in polygon):
            raise ValueError("Malformed polygon")
        ImageDraw.Draw(canvas).polygon([(x * sx, y * sy) for x, y in polygon], fill=1)
    else:
        x, y, w, h = item["bbox"]
        if not all(math.isfinite(v) for v in (x, y, w, h)) or min(w, h) <= 0:
            raise ValueError("Malformed xywh box")
        # Half-open xywh extents become inclusive pixel-centre bounds for Pillow.
        bounds = (math.ceil(x*sx-.5), math.ceil(y*sy-.5), math.ceil((x+w)*sx-.5)-1, math.ceil((y+h)*sy-.5)-1)
        ImageDraw.Draw(canvas).rectangle(bounds, fill=1)
    mask = np.asarray(canvas, dtype=bool)
    if not mask.any():
        raise ValueError("Geometry has no pixels in the declared image")
    return mask


def main():
    payload = json.load(sys.stdin)
    size = tuple(payload["size"])
    scale = [v / original for v, original in zip(size, payload["labelSize"])]
    labels = payload["labels"]
    gt = np.full((size[1], size[0]), -1, dtype=np.int32)
    for i, label in enumerate(labels):
        gt[pixels(label, size, scale)] = i
    areas = np.bincount(gt[gt >= 0], minlength=len(labels))
    candidates = []
    verdicts = []
    for di, detection in enumerate(payload["detections"]):
        mask = pixels(detection, size, (1, 1))
        visible = gt[mask]
        intersections = np.bincount(visible[visible >= 0], minlength=len(labels))
        hits = np.flatnonzero(intersections).tolist()
        competing = []
        detection_area = int(mask.sum())
        for gi in hits:
            intersection = int(intersections[gi])
            union = detection_area + int(areas[gi]) - intersection
            iou = intersection / union
            if iou >= .5:
                candidates.append((iou, di, gi))
            if labels[gi]["physical"] and (iou >= .5 or intersection == areas[gi]):
                competing.append(gi)
        verdicts.append({"matched": None, "iou": None, "overlap": hits,
                         "competing": competing if len(competing) > 1 else []})
    # eval/run_eval.py::match_detections uses this same descending tuple order,
    # including detection and ground-truth indexes as deterministic tiebreakers.
    used_labels = set()
    for iou, di, gi in sorted(candidates, reverse=True):
        if verdicts[di]["matched"] is None and gi not in used_labels:
            verdicts[di].update(matched=gi, iou=iou)
            used_labels.add(gi)
    print(json.dumps(verdicts))


if __name__ == "__main__":
    main()
