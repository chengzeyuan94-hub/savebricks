"""Recognition stage shared by the HTTP handler and paired local regressions."""

import time
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

from api.background import filter_background
from api.colour_review import flag_colour_review
from api.detection_payload import public_detection
from api.dense_surface import filter_dense_surface
from api.nonbrick import NonBrickHead
from api.photo_quality import photo_quality


GATE_MODES = ("gate", "combined", "dense-gate", "dense-combined", "context-combined", "review-head", "review-only")
MODES = ("disabled", "head") + GATE_MODES + tuple(mode + "-colour-review" for mode in GATE_MODES)


def policy_options(mode: str, root: str | Path = ".") -> dict[str, Any]:
    if mode not in MODES:
        raise ValueError("Unknown foreground policy: " + mode)
    base = mode.removesuffix("-colour-review")
    learn_background = base in {"head", "combined", "dense-combined", "context-combined", "review-head"}
    review_only_gate = base in {"review-head", "review-only"}
    return {"use_gate": base in GATE_MODES,
            "dense": base.startswith("dense-") or review_only_gate or base == "context-combined",
            "head": NonBrickHead.load(root) if learn_background else None,
            "review_only_gate": review_only_gate, "original_context": base == "context-combined",
            "colour_review": base != mode}


def classify_foreground(image: Image.Image, seg, shape, colour, *, use_gate: bool,
                        head: NonBrickHead | None, dense: bool = False, colour_review: bool = False,
                        review_only_gate: bool = False, original_context: bool = False,
                        screenshot: bool = False) -> dict[str, Any]:
    start = time.perf_counter()
    dets = seg.detections
    if use_gate:
        dets, _ = filter_background(image, dets)
        if dense:
            dets, _ = filter_dense_surface(image, seg.detections, dets)
        if review_only_gate:
            surviving_ids = {det["id"] for det in dets}
            for det in seg.detections:
                if det["id"] not in surviving_ids:
                    det["background_risk"] = True
            dets = seg.detections
    if head is not None and dets:
        scores = head.predict(np.asarray(image), dets)
        dets = [det for det, probability in zip(dets, scores, strict=True) if probability < head.threshold]
    # Removing a proposal can change scale voting or white balance for unrelated
    # pieces. Mark exclusions first, then use the original photo context once.
    # Only the retained proposals can reach the public response or single review.
    context = seg.detections if original_context else dets
    classification = shape.classify_detections(image, context) if shape is not None else {}
    if context:
        colour.analyse(image, context)
    if colour_review and dets:
        flag_colour_review(image, seg.detections, dets)
    quality = photo_quality(image.size, dets, classification, seg.settings, screenshot)
    return {
        "image": {"width": image.width, "height": image.height, "long_side": max(image.size)},
        "detections": [public_detection(det) for det in dets],
        "crowded": bool(seg.crowded),
        **quality,
        "timings": {"segment_s": round(float(seg.elapsed_s), 3),
                    "classify_s": round(time.perf_counter() - start, 3)},
    }
