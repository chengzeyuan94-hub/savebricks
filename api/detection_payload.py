"""Shape and colour evidence exposed to the mobile review flow."""

from typing import Any


def public_detection(det: dict[str, Any]) -> dict[str, Any]:
    colour_candidates = det.get("colour_candidates") or []
    colour_score = float(colour_candidates[0]["score"]) if colour_candidates else 0.0
    shape = det.get("shape")
    if shape is not None:
        part = str(shape.part)
        candidates = shape.candidates[:5]
        confidence = float(shape.confidence)
        uncertain = bool(shape.uncertain)
    else:
        part = "other"
        candidates = []
        confidence = min(0.49, float(det.get("mask_score", 0.0)) * colour_score)
        uncertain = True
    if det.get("colour_close_call"):
        confidence *= 0.82
    if det.get("colour_very_close"):
        confidence *= 0.88
    if det.get("colour_far"):
        confidence *= 0.75
    risk = bool(det.get("background_risk"))
    result = {
        "id": det["id"], "bbox": det["bbox"], "polygon": det["polygon"], "part": part,
        "colour": int(det.get("colour", 71)), "colour_candidates": colour_candidates,
        # Existing clients require candidates[0] for batch review. Keep the real
        # scores available to a single-piece ballot without enabling that shortcut.
        "candidates": [] if risk else candidates,
        "confidence": round(float(max(0.0, min(0.49 if risk else 1.0, confidence))), 3),
        "uncertain": uncertain or risk,
        "background_risk": risk,
    }
    if risk:
        result["manual_candidates"] = candidates
    return result
