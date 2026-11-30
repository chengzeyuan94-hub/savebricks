"""Recognition stage shared by the HTTP handler and paired local regressions."""

import time
import os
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
MODES = ("disabled", "head") + GATE_MODES + tuple(mode + "-colour-review" for mode in GATE_MODES) + ("v12-candidate",)
V12_DEFAULT_WEIGHTS = "weights/recog-v4"
V12_DEFAULT_NONBRICK = "weights/recog-v4/nonbrick-head.json"


def _env_flag(name: str, default: bool, overrides: dict[str, Any] | None = None) -> bool:
    if overrides is not None and name in overrides and overrides[name] is not None:
        return bool(overrides[name])
    raw = os.getenv(name)
    if raw is None or raw == "":
        return default
    return raw.strip().lower() not in {"0", "false", "no", "off"}


def v12_service_options(root: str | Path = ".", overrides: dict[str, Any] | None = None) -> dict[str, Any]:
    root_path = Path(root)
    ov = overrides or {}
    weights = ov.get("weights") or os.getenv("SAVEBRICK_V12_WEIGHTS") or os.getenv("SAVEBRICK_SHAPE_WEIGHTS") or V12_DEFAULT_WEIGHTS
    merge_fragments = _env_flag("SAVEBRICK_V12_MERGE_FRAGMENTS", True, ov)
    fragment_guard = _env_flag("SAVEBRICK_V12_FRAGMENT_GUARD", True, ov)
    use_gate = _env_flag("SAVEBRICK_V12_BACKGROUND_GATE", True, ov)
    use_head = _env_flag("SAVEBRICK_V12_NONBRICK_HEAD", True, ov)
    colour_review = _env_flag("SAVEBRICK_V12_COLOUR_REVIEW", True, ov)
    artifact_override = ov.get("nonbrick_artifact") or os.getenv("SAVEBRICK_NONBRICK_ARTIFACT")
    head = None
    head_source = None
    if use_head:
        if artifact_override:
            head = NonBrickHead.load(root_path, artifact=artifact_override)
            head_source = str(artifact_override)
        elif (root_path / V12_DEFAULT_NONBRICK).is_file():
            head = NonBrickHead.load(root_path, artifact=V12_DEFAULT_NONBRICK)
            head_source = V12_DEFAULT_NONBRICK
        else:
            head = NonBrickHead.load(root_path)
            head_source = "evidence/recog-background/nonbrick-head.json"
    return {
        "weights": str(weights),
        "merge_fragments": merge_fragments,
        "fragment_guard": fragment_guard,
        "use_gate": use_gate,
        "dense": use_gate,
        "head": head,
        "head_source": head_source,
        "review_only_gate": use_gate,
        "original_context": False,
        "colour_review": colour_review,
        "include_policy": True,
    }


def policy_options(mode: str, root: str | Path = ".", overrides: dict[str, Any] | None = None) -> dict[str, Any]:
    if mode not in MODES:
        raise ValueError("Unknown foreground policy: " + mode)
    if mode == "v12-candidate":
        opts = v12_service_options(root, overrides=overrides)
        return {
            k: opts[k]
            for k in (
                "use_gate",
                "dense",
                "head",
                "review_only_gate",
                "original_context",
                "colour_review",
                "fragment_guard",
                "include_policy",
            )
        }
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
                        screenshot: bool = False, fragment_guard: bool | None = None,
                        include_policy: bool = False) -> dict[str, Any]:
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
    prev_fg = None
    if shape is not None and fragment_guard is not None and hasattr(shape, "fragment_guard_config"):
        prev_fg = dict(shape.fragment_guard_config)
        shape.fragment_guard_config = dict(prev_fg) | {"enabled": bool(fragment_guard)}
    try:
        classification = shape.classify_detections(image, context) if shape is not None else {}
    finally:
        if prev_fg is not None:
            shape.fragment_guard_config = prev_fg
    if context:
        colour.analyse(image, context)
    if colour_review and dets:
        flag_colour_review(image, seg.detections, dets)
    quality = photo_quality(image.size, dets, classification, seg.settings, screenshot)
    response = {
        "image": {"width": image.width, "height": image.height, "long_side": max(image.size)},
        "detections": [public_detection(det) for det in dets],
        "crowded": bool(seg.crowded),
        **quality,
        "timings": {"segment_s": round(float(seg.elapsed_s), 3),
                    "classify_s": round(time.perf_counter() - start, 3)},
    }
    if include_policy:
        response["policy"] = {
            "merge_fragments": bool(seg.settings.get("merge_fragments", False)) if isinstance(seg.settings, dict) else False,
            "fragment_guard": bool(
                fragment_guard
                if fragment_guard is not None
                else getattr(shape, "fragment_guard_config", {}).get("enabled", False)
            ),
            "background_gate": bool(use_gate),
            "nonbrick_head": head is not None,
            "colour_review": bool(colour_review),
        }
    return response
