"""Additional review for tiny proposals in densely populated photos, after the broad gate."""

from __future__ import annotations

from functools import lru_cache
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from api.background import estimate_surface, proposal_features


def dense_context(size, proposals):
    width, height = size
    if not proposals:
        return False, 0., 0.
    sides = [min(d["bbox"][2:]) for d in proposals]
    median = float(np.median(sides))
    density = len(proposals) * 1e6 / (width * height)
    # SAM measures actual mask footprints. These are conservative proxies for the
    # low-pitch condition; a pixel-per-stud value would need the later shape stage.
    return bool(len(proposals) >= 60 and density >= 200 and median <= 28), median, density


def gap_signals(f):
    # A stud or specular ridge on the surface-coloured interior is evidence that the
    # patch has its own relief. A supported silhouette against the exposed surface
    # is independent evidence for a smooth tile lacking studs.
    inside_share = .4*f[0] + .6*f[1]
    relief = f[19]
    outline = f[14]
    # A hole can follow a sharp neighbouring edge on one side. An outline is stronger
    # when the outside ring also resembles the supporting surface and the interior
    # has its own coherent colour or shading.
    coherent_outline = outline * max(0., 1 - min(1., f[15]/3))
    return float(inside_share), float(relief), float(coherent_outline)


def absolute_relief(surface, det):
    x,y,w,h = det["bbox"]
    m = det["mask"][y:y+h,x:x+w].astype(np.uint8)
    core = cv2.erode(m, np.ones((3,3), np.uint8), borderType=cv2.BORDER_CONSTANT, borderValue=0).astype(bool)
    if core.sum()<8:
        core=m.astype(bool)
    if not core.any():
        return 1.
    return float((surface.detail[y:y+h,x:x+w][core] > 4.).mean())


@lru_cache(maxsize=1)
def _settings():
    return json.loads(Path(__file__).with_name("dense-surface-calibration.json").read_text())


def filter_dense_surface(image, proposals, kept):
    """Returns surviving proposals plus counts; the shortlist already passed the broad gate."""
    size = image.size if isinstance(image, Image.Image) else image.shape[:2][::-1]
    active, median, density = dense_context(size, proposals)
    info = {"active": active, "median_short_side": round(median,1), "per_megapixel": round(density,1),
            "rejected": 0, "review": 0}
    if not active or not kept:
        return kept, info
    cfg = _settings()
    rgb = np.asarray(image.convert("RGB") if isinstance(image, Image.Image) else image, dtype=np.uint8)
    surface = estimate_surface(rgb, proposals)
    result = []
    for det in kept:
        support, relief, outline = gap_signals(proposal_features(surface, det))
        if (relief <= cfg["max_relief"] and outline <= cfg["max_outline"] and
                absolute_relief(surface,det) <= cfg["max_absolute"]):
            if det.get("background_risk") and support >= cfg["min_share"]:
                info["rejected"] += 1
                continue
            if support >= cfg["review_share"] and not det.get("background_risk"):
                det["background_risk"] = True
                info["review"] += 1
        result.append(det)
    return result, info
