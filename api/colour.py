"""Robust catalogue colour estimation for detected brick masks."""

from __future__ import annotations

import json
import math
import pickle
import re
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image

REQUIRED_CODES = [0, 1, 2, 4, 14, 15, 19, 25, 27, 29, 70, 71, 72, 73, 320, 322]
LDCONFIG_FALLBACK = Path("/Users/chengzeyuan/Developer/REA/research/studio/refs/ldraw-nova/data/ldraw/LDConfig.ldr")


def hex_to_rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip("#")
    return tuple(int(value[i : i + 2], 16) for i in (0, 2, 4))  # type: ignore[return-value]


def load_catalogue(root: str | Path = ".") -> dict[int, tuple[int, int, int]]:
    root = Path(root)
    colours_json = root / "catalog" / "colours.json"
    result: dict[int, tuple[int, int, int]] = {}
    if colours_json.exists():
        data = json.loads(colours_json.read_text(encoding="utf-8"))
        for row in data.get("colours", []):
            code = int(row.get("code"))
            if code in REQUIRED_CODES and row.get("rgb"):
                result[code] = hex_to_rgb(str(row["rgb"]))
    if len(result) == len(REQUIRED_CODES):
        return result

    candidates = [root / "ldraw" / "LDConfig.ldr", LDCONFIG_FALLBACK]
    for path in candidates:
        if not path.exists():
            continue
        for line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
            if not line.startswith("0 !COLOUR"):
                continue
            m = re.search(r"CODE\s+(\d+)\s+VALUE\s+#([0-9A-Fa-f]{6})", line)
            if m:
                code = int(m.group(1))
                if code in REQUIRED_CODES:
                    result[code] = hex_to_rgb(m.group(2))
        if len(result) == len(REQUIRED_CODES):
            break
    missing = sorted(set(REQUIRED_CODES) - set(result))
    if missing:
        raise RuntimeError(f"missing catalogue colours: {missing}")
    return {code: result[code] for code in REQUIRED_CODES}


def srgb_to_lab(rgb: np.ndarray) -> np.ndarray:
    """Convert RGB uint8/float 0..255 array (...,3) to CIE Lab D65."""
    arr = rgb.astype(np.float64) / 255.0
    linear = np.where(arr <= 0.04045, arr / 12.92, ((arr + 0.055) / 1.055) ** 2.4)
    r, g, b = linear[..., 0], linear[..., 1], linear[..., 2]
    x = r * 0.4124564 + g * 0.3575761 + b * 0.1804375
    y = r * 0.2126729 + g * 0.7151522 + b * 0.0721750
    z = r * 0.0193339 + g * 0.1191920 + b * 0.9503041
    xn, yn, zn = 0.95047, 1.0, 1.08883
    eps = 216 / 24389
    kappa = 24389 / 27

    def f(t: np.ndarray) -> np.ndarray:
        return np.where(t > eps, np.cbrt(t), (kappa * t + 16) / 116)

    fx, fy, fz = f(x / xn), f(y / yn), f(z / zn)
    L = 116 * fy - 16
    a = 500 * (fx - fy)
    bb = 200 * (fy - fz)
    return np.stack([L, a, bb], axis=-1)


def deltae76(lab1: np.ndarray, lab2: np.ndarray) -> np.ndarray:
    return np.sqrt(np.sum((lab1 - lab2) ** 2, axis=-1))


def interior_pixels(image: np.ndarray, mask: np.ndarray, bbox: list[int] | None = None, trim: bool = True) -> np.ndarray:
    if bbox is not None and len(bbox) == 4 and bbox[2] > 0 and bbox[3] > 0:
        x0, y0 = int(bbox[0]), int(bbox[1])
        x1, y1 = x0 + int(bbox[2]), y0 + int(bbox[3])
        x0, y0 = max(0, x0), max(0, y0)
        x1, y1 = min(image.shape[1], x1), min(image.shape[0], y1)
        image = image[y0:y1, x0:x1]
        mask = mask[y0:y1, x0:x1]
    ys, xs = np.nonzero(mask)
    if not len(xs):
        return np.empty((0, 3), dtype=np.uint8)
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    bw, bh = x1 - x0, y1 - y0
    k = max(3, int(round(min(bw, bh) * 0.16)))
    if k % 2 == 0:
        k += 1
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    eroded = cv2.erode(mask.astype(np.uint8), kernel, iterations=1).astype(bool)
    if eroded.sum() < max(8, int(mask.sum() * 0.08)):
        cx0, cx1 = x0 + bw // 4, max(x0 + bw // 4 + 1, x1 - bw // 4)
        cy0, cy1 = y0 + bh // 4, max(y0 + bh // 4 + 1, y1 - bh // 4)
        eroded = np.zeros_like(mask, dtype=bool)
        eroded[cy0:cy1, cx0:cx1] = mask[cy0:cy1, cx0:cx1]
    pixels = image[eroded]
    if not len(pixels):
        pixels = image[mask]
    if trim and len(pixels) > 12:
        lum = pixels.astype(np.float32) @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
        lo, hi = np.percentile(lum, [20, 88])
        trimmed = pixels[(lum >= lo) & (lum <= hi)]
        if len(trimmed) >= 5:
            pixels = trimmed
    return pixels


def white_balance_gains(image: np.ndarray, union_mask: np.ndarray) -> np.ndarray:
    outside = ~union_mask
    pixels = image[outside]
    if len(pixels) < image.shape[0] * image.shape[1] * 0.03:
        pixels = image.reshape(-1, 3)
    if len(pixels) == 0:
        return np.ones(3, dtype=np.float64)
    flat = pixels.astype(np.float32)
    neutral = flat[(flat.max(axis=1) - flat.min(axis=1) < 28) & (flat.mean(axis=1) > 45) & (flat.mean(axis=1) < 235)]
    neutral_frac = float(len(neutral) / max(1, len(flat)))
    if len(neutral) < 500 or neutral_frac < 0.20:
        return np.ones(3, dtype=np.float64)
    reference = np.median(neutral, axis=0)
    target = float(reference.mean())
    gains = np.clip(target / np.maximum(reference, 8.0), 0.82, 1.22)
    # Large corrections usually mean the low-saturation pixels are shadows or
    # coloured background rather than a dominant neutral surface.
    if float(np.linalg.norm(np.log(np.maximum(gains, 1e-6)))) > 0.08:
        return np.ones(3, dtype=np.float64)
    return gains


def scene_colour_context(image: np.ndarray, union_mask: np.ndarray, gains: np.ndarray) -> np.ndarray:
    """Scene statistics used as exposure context for the learned colour model."""
    # Percentile statistics are stable to moderate downsampling and this function is
    # evaluated once per image, including during training-data scans.
    scale = min(1.0, 512.0 / max(image.shape[0], image.shape[1]))
    if scale < 1.0:
        small_size = (max(1, int(round(image.shape[1] * scale))), max(1, int(round(image.shape[0] * scale))))
        image = cv2.resize(image, small_size, interpolation=cv2.INTER_AREA)
        union_mask = cv2.resize(union_mask.astype(np.uint8), small_size, interpolation=cv2.INTER_NEAREST).astype(bool)
    corrected = np.clip(image.astype(np.float64) * gains, 0, 255)
    lab_image = srgb_to_lab(corrected.reshape(-1, 3)).reshape(image.shape)
    background = lab_image[~union_mask]
    if len(background) < image.shape[0] * image.shape[1] * 0.03:
        background = lab_image.reshape(-1, 3)
    bg_l = float(np.median(background[:, 0])) if len(background) else 50.0
    all_l = lab_image[:, :, 0].reshape(-1)
    all_a = lab_image[:, :, 1].reshape(-1)
    all_b = lab_image[:, :, 2].reshape(-1)
    chroma = np.sqrt(all_a * all_a + all_b * all_b)
    neutral = all_l[chroma < 12]
    if len(neutral) < 100:
        neutral = all_l
    # Chromatic illumination is estimated from low-chroma pixels on the pieces
    # themselves, not from the background. This uses neutral bricks/specular
    # highlights when present and avoids depending on a background colour family.
    piece_l = lab_image[:, :, 0][union_mask]
    piece_a = lab_image[:, :, 1][union_mask]
    piece_b = lab_image[:, :, 2][union_mask]
    if len(piece_l) >= 100:
        piece_chroma = np.sqrt(piece_a * piece_a + piece_b * piece_b)
        cut = float(np.percentile(piece_chroma, 18))
        sel = piece_chroma <= cut
        illum_a = float(np.median(piece_a[sel]))
        illum_b = float(np.median(piece_b[sel]))
    else:
        illum_a = 0.0
        illum_b = 0.0
    return np.array(
        [
            bg_l,
            float(np.percentile(all_l, 90)),
            float(np.percentile(all_l, 98)),
            float(np.percentile(neutral, 90)),
            float(np.percentile(neutral, 98)),
            illum_a,
            illum_b,
        ],
        dtype=np.float32,
    )


def piece_colour_feature(pixels: np.ndarray) -> np.ndarray:
    """Median chromaticity plus within-piece luminance distribution."""
    labs = srgb_to_lab(np.asarray(pixels, dtype=np.float64))
    if labs.ndim == 1:
        labs = labs.reshape(1, 3)
    median = np.median(labs, axis=0)
    lum = labs[:, 0]
    return np.array(
        [
            float(median[0]),
            float(median[1]),
            float(median[2]),
            float(np.percentile(lum, 10)),
            float(np.percentile(lum, 90)),
            float(lum.std()),
        ],
        dtype=np.float32,
    )


def contextual_colour_feature(piece_feature: np.ndarray, context: np.ndarray) -> np.ndarray:
    return np.concatenate([np.asarray(piece_feature, dtype=np.float32), np.asarray(context, dtype=np.float32)]).astype(np.float32)

def selective_piece_colour_feature(pixels: np.ndarray, gains: np.ndarray, chroma_threshold: float = 35.0) -> tuple[np.ndarray, bool]:
    """Apply scene white balance where it matters most: low-chroma pieces.

    Saturated pieces already carry a strong colour signal; correcting them with an
    approximate background white balance can move orange/red/yellow across a sharp
    catalogue boundary. Neutral, grey, white and tan pieces are the ones whose
    interpretation depends most strongly on the illumination estimate.
    """
    raw_feature = piece_colour_feature(pixels)
    chroma = float(math.hypot(float(raw_feature[1]), float(raw_feature[2])))
    if np.any(np.asarray(gains) != 1.0) and chroma < chroma_threshold:
        corrected = np.clip(pixels.astype(np.float64) * gains, 0, 255)
        return piece_colour_feature(corrected), True
    return raw_feature, False




class ColourMatcher:
    def __init__(self, root: str | Path = ".") -> None:
        self.root = Path(root)
        self.catalogue_rgb = load_catalogue(root)
        codes = sorted(self.catalogue_rgb)
        self.codes = codes
        self.rgb = np.array([self.catalogue_rgb[c] for c in codes], dtype=np.float64)
        self.lab = srgb_to_lab(self.rgb)
        self.colour_model = None
        self.colour_model_meta: dict[str, Any] = {"feature": "lab_v0"}
        model_path = self.root / "api" / "artifacts" / "colour.pkl"
        if model_path.exists():
            try:
                with model_path.open("rb") as f:
                    loaded = pickle.load(f)
                if isinstance(loaded, dict) and "model" in loaded:
                    self.colour_model = loaded["model"]
                    self.colour_model_meta = dict(loaded)
                else:
                    self.colour_model = loaded
                    self.colour_model_meta = {"feature": "lab_v0"}
            except Exception:
                self.colour_model = None

    def match_lab(self, lab: np.ndarray, context: np.ndarray | None = None) -> tuple[int, list[dict[str, float | int]], bool, list[float]]:
        distances = deltae76(self.lab, np.asarray(lab, dtype=np.float64)[:3])
        if self.colour_model is not None:
            feature = np.asarray(lab, dtype=np.float32)
            model_feature = self.colour_model_meta.get("feature")
            if model_feature in {"lab_scene_v1", "lab_lum_scene_v2", "lab_lum_scene_chroma_v3_mlp", "lab_lum_scene_v3_mlp", "lab_lum_piecechroma_v4"}:
                if context is None:
                    context = np.full(5, float(lab[0]), dtype=np.float32)
                if model_feature in {"lab_lum_scene_v2", "lab_lum_scene_chroma_v3_mlp", "lab_lum_scene_v3_mlp", "lab_lum_piecechroma_v4"} and len(feature) == 3:
                    feature = np.array([feature[0], feature[1], feature[2], feature[0], feature[0], 0.0], dtype=np.float32)
                feature = contextual_colour_feature(feature, context)
            probs = self.colour_model.predict_proba(feature.reshape(1, -1))[0]
            classes = [int(x) for x in self.colour_model.classes_]
            order = np.argsort(probs)[::-1]
            best_i = int(order[0])
            second_i = int(order[1])
            best_p = float(probs[best_i])
            second_p = float(probs[second_i])
            close = bool((best_p - second_p) < 0.25 or best_p < 0.55)
            candidates = [
                {"colour": int(classes[best_i]), "score": round(best_p, 3)},
                {"colour": int(classes[second_i]), "score": round(second_p, 3)},
            ]
            # Keep catalogue ΔE values as diagnostics; model probability is authoritative.
            best_code = int(classes[best_i])
            second_code = int(classes[second_i])
            bi = self.codes.index(best_code) if best_code in self.codes else 0
            si = self.codes.index(second_code) if second_code in self.codes else 0
            return best_code, candidates, close, [float(distances[bi]), float(distances[si]), float(distances.min())]
        order = np.argsort(distances)
        best_i = int(order[0])
        second_i = int(order[1])
        best_d = float(distances[best_i])
        second_d = float(distances[second_i])
        # Bounded, monotonic relative scores; not calibrated probabilities.
        best_score = 1.0 / (1.0 + best_d / 12.0)
        second_score = 1.0 / (1.0 + second_d / 12.0)
        close = bool((second_d - best_d) < 4.0 or (best_d < 18.0 and second_d / max(best_d, 0.1) < 1.35))
        candidates = [
            {"colour": int(self.codes[best_i]), "score": round(float(best_score), 3)},
            {"colour": int(self.codes[second_i]), "score": round(float(second_score), 3)},
        ]
        return int(self.codes[best_i]), candidates, close, [best_d, second_d, best_d]

    def analyse(self, image: Image.Image, detections: list[dict[str, Any]]) -> dict[str, Any]:
        arr = np.asarray(image.convert("RGB"))
        union = np.zeros(arr.shape[:2], dtype=bool)
        for det in detections:
            mask = det.get("mask")
            if mask is not None:
                union |= mask.astype(bool)
        raw_gains = white_balance_gains(arr, union)
        gains = raw_gains
        context = scene_colour_context(arr, union, gains)
        close_count = 0
        for det in detections:
            mask = det.get("mask")
            if mask is None or not np.any(mask):
                continue
            pixels = interior_pixels(arr, mask.astype(bool), det.get("bbox"), trim=False)
            if not len(pixels):
                continue
            piece_feature, wb_applied = selective_piece_colour_feature(pixels, gains)
            colour, candidates, close, distances = self.match_lab(piece_feature, context)
            det["colour_wb_applied"] = bool(wb_applied)
            raw_candidates = [dict(x) for x in candidates]
            min_distance = float(distances[2]) if len(distances) >= 3 else float(distances[0])
            far = bool(min_distance >= 30.0)
            reliability = 1.0
            if close:
                reliability *= 0.85
            if far:
                reliability *= 0.70
            if reliability < 1.0:
                for cand in candidates:
                    cand["score"] = round(float(cand["score"]) * reliability, 3)
            det["colour"] = colour
            det["colour_candidates"] = candidates
            det["colour_close_call"] = close
            det["colour_far"] = far
            if self.colour_model is not None and len(raw_candidates) >= 2:
                margin = float(raw_candidates[0]["score"]) - float(raw_candidates[1]["score"])
                det["colour_very_close"] = bool(margin < 0.08 and float(raw_candidates[0]["score"]) < 0.75)
            else:
                det["colour_very_close"] = bool(len(distances) >= 2 and (float(distances[1]) - float(distances[0])) < 1.2)
            det["colour_distances"] = distances
            close_count += int(close)
        return {
            "white_balance_gains": [round(float(x), 4) for x in raw_gains],
            "close_calls": close_count,
        }
