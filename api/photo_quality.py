"""Upload quality signals in the pixel coordinates sent to the recogniser."""

from __future__ import annotations

import math
from typing import Any

from PIL import Image

from api.measure import estimate_photo_scale


def screenshot_metadata(image: Image.Image) -> bool:
    """Only report a screenshot when the encoder explicitly identifies one."""
    fields = [image.info.get("Software"), image.info.get("Description")]
    try:
        tags = image.getexif()
        fields.extend((tags.get(305), tags.get(270)))
    except (OSError, SyntaxError, ValueError):
        # Malformed optional EXIF can accompany an otherwise decodable photograph.
        pass
    return any(isinstance(s, str) and any(token in s.casefold() for token in
               ("screenshot", "screen shot", "screencapture", "screen capture", "屏幕截图")) for s in fields)


def _stud_pitch(size: tuple[int, int], detections: list[dict], classification: dict) -> tuple[float | None, str | None]:
    measured = classification.get("measurement") or {}
    if measured.get("reliable") and measured.get("s0"):
        value = float(measured["s0"])
        if math.isfinite(value) and value > 0:
            return value, "measurement"
    # The default 51-mould head does not run the optional scale estimator. Use
    # independent physical stud proposals, without inferring scale from a guessed mould.
    studs = [dict(stud, parent_idx=i) for i, det in enumerate(detections) for stud in det.get("studs", [])]
    if len({s["parent_idx"] for s in studs}) >= 3:
        width, height = size
        estimate = estimate_photo_scale((height, width), detections, [], [], {}, stud_candidates=studs,
                                        config={"use_classifier_votes": False, "perspective": False})
        if estimate.reliable:
            return float(estimate.s0), "stud_geometry"
    # At very small scales SAM cannot isolate studs. The existing size voter
    # reports a trimmed median pitch from confident shape/area pairs.
    vote = classification.get("scale") or {}
    value = float(vote.get("scale", 0))
    if vote.get("votes", 0) >= 12 and math.isfinite(value) and value > 0:
        return value, "mould_vote"
    return None, None


def photo_quality(size: tuple[int, int], detections: list[dict], classification: dict,
                  segmentation: dict[str, Any], screenshot: bool = False) -> dict[str, Any]:
    long_side = max(size)
    pitch, source = _stud_pitch(size, detections, classification)
    reasons = []
    # Below half the lower edge of the 30–50 px/stud working range, or a small
    # upload with no reliable physical scale. A close-up can be usable at 1024 px.
    if pitch is not None and pitch < 15:
        reasons.append("small_studs")
    if pitch is None and long_side < 1500:
        reasons.append("low_resolution")
    # This is SAM's density criterion; its separate darkness-based crowded flag
    # also fires on dark empty tabletops and is unsuitable for a retake warning.
    if segmentation.get("density_per_megapixel", 0) > 260:
        reasons.append("dense_pile")
    if screenshot:
        reasons.append("screenshot_metadata")
    return {"quality": "low" if reasons else "ok", "quality_reasons": reasons,
            "pixel_scale_source": source,
            "pixels_per_stud": round(pitch, 1) if pitch is not None else None}
