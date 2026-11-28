"""Replay the independent six-patch floor-colour proxy on the private local photo."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw


# Chosen by eye on the unobstructed wood before candidate scoring.
PATCH_CENTRES = ((64, 45), (536, 106), (621, 235), (24, 457), (614, 680), (56, 969))


def assess(photo: Path, response: Path) -> dict:
    with Image.open(photo) as image:
        if image.size != (706, 1024):
            raise ValueError("The reference patch coordinates require the original 706 × 1024 image")
        rgb = np.asarray(image.convert("RGB"), dtype=float)
    sample = np.concatenate([rgb[y-16:y+17, x-16:x+17].reshape(-1, 3) for x, y in PATCH_CENTRES])
    mean, std = sample.mean(axis=0), sample.std(axis=0)
    compatible = (np.abs(rgb - mean) <= 2 * std).all(axis=2)
    rows = json.loads(response.read_text())["detections"]
    floor, strongly_compatible, in_batch, uncertain_batch, tan = [], [], [], [], []
    examples = {}
    for det in rows:
        mask = Image.new("1", (706, 1024))
        ImageDraw.Draw(mask).polygon([tuple(p) for p in det["polygon"]], fill=1)
        share = float(compatible[np.asarray(mask)].mean())
        identifier = det["id"]
        if identifier in ("d155", "d233", "d117"):
            examples[identifier] = share
        if share <= .5:
            continue
        floor.append(identifier)
        if share > .8:
            strongly_compatible.append(identifier)
        if det["colour"] == 19:
            tan.append(identifier)
        first = next(iter(det.get("candidates") or []), {})
        if first.get("part") not in (None, "other") and first.get("score", 0) >= .05:
            in_batch.append(identifier)
            if det["uncertain"]:
                uncertain_batch.append(identifier)
    return {
        "method": "Independent reference: Pillow-filled polygons, six 33×33 clear-floor patches, RGB channels each within ±2 population standard deviations.",
        "image_sha256": hashlib.sha256(photo.read_bytes()).hexdigest(),
        "response_sha256": hashlib.sha256(response.read_bytes()).hexdigest(),
        "patch_centres": PATCH_CENTRES, "patch_side": 33,
        "mean_rgb": mean.tolist(), "std_rgb": std.tolist(), "detections": len(rows),
        "over_half": len(floor), "floor_ids": floor, "over_80": len(strongly_compatible),
        "over_half_batch_score": len(in_batch), "over_half_batch_uncertain": len(uncertain_batch),
        "batch_ids": uncertain_batch, "over_half_tan": len(tan), "named_examples": examples,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("photo", type=Path)
    parser.add_argument("response", type=Path)
    args = parser.parse_args()
    print(json.dumps(assess(args.photo, args.response), ensure_ascii=False, indent=2))
