"""Recompute the independent floor-colour reference for the original local replay.

The six bare-wood patches and the three visually annotated IDs come from the
recognition review in evidence/recog-background/xhs-{baseline-oracle,manual-labels}.json.
Neither this test nor those labels are used by the application.
"""
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

photo, response = (Path(arg) for arg in sys.argv[1:])
assert hashlib.sha256(photo.read_bytes()).hexdigest() == "d707c0dfbef41d9d4610ec0de97c5fe87879c4b2cc8b25065a56f2f638496e4f"
assert hashlib.sha256(response.read_bytes()).hexdigest() == "a3fe724d413beac0fb0bf19ab6b6771dcec79959808448400e6f09c94a27f3bd"
with Image.open(photo) as image:
    rgb = np.asarray(image.convert("RGB"), dtype=float)
assert rgb.shape == (1024, 706, 3)
centres = [(64, 45), (536, 106), (621, 235), (24, 457), (614, 680), (56, 969)]
sample = np.concatenate([rgb[y-16:y+17, x-16:x+17].reshape(-1, 3) for x, y in centres])
floor_pixels = (np.abs(rgb - sample.mean(axis=0)) <= 2 * sample.std(axis=0)).all(axis=2)
majority = []
for detection in json.loads(response.read_bytes())["detections"]:
    mask = Image.new("1", (706, 1024))
    ImageDraw.Draw(mask).polygon([tuple(point) for point in detection["polygon"]], fill=1)
    if floor_pixels[np.asarray(mask)].mean() > 0.5:
        majority.append(detection["id"])
assert len(majority) == 8
print(json.dumps({"pixelMajority": majority, "visualMajority": ["d2", "d3", "d54"]}))
