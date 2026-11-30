"""Learned binary objectness branch. A physical out-of-catalogue piece is still a brick."""
from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np


LABEL = "not-a-brick"
ARTIFACT = "evidence/recog-background/nonbrick-head.json"
FEATURES = (
    "rim_step_q25", "rim_step_median", "rim_step_q75", "rim_vs_interior",
    "interior_edge_q50", "interior_edge_q85", "interior_edge_q95", "ring_edge_q85",
    "edge_texture_ratio", "interior_orientation", "ring_orientation",
    "inner_light_range", "inner_chroma_range", "ring_light_range",
    "highlight_tail", "dark_tail", "inside_outside_colour", "inside_matches_ring",
    "broad_edge_fraction", "interior_laplacian", "ring_laplacian",
)


def crop_features(rgb: np.ndarray, mask: np.ndarray) -> np.ndarray | None:
    """Take a padded RGB patch and aligned SAM mask. No absolute hue or pixel position."""
    height, width = mask.shape
    scale = min(1.0, 128 / max(width, height))
    if scale < 1:
        size = (max(1, round(width * scale)), max(1, round(height * scale)))
        rgb = cv2.resize(rgb, size, interpolation=cv2.INTER_AREA)
        mask = cv2.resize(mask.astype(np.uint8), size, interpolation=cv2.INTER_NEAREST)
    mask = mask.astype(np.uint8)
    n = int(mask.sum())
    if n < 7:
        return None
    radius = int(np.clip(round(np.sqrt(n) / 14), 1, 5))
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * radius + 1,) * 2)
    inside = mask.astype(bool)
    inner = cv2.erode(mask, kernel).astype(bool)
    ring = cv2.dilate(mask, kernel, iterations=3).astype(bool) & ~inside
    rim = inside & ~inner
    if not ring.any() or not rim.any():
        return None
    if inner.sum() < 5:
        inner = inside
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    lab[:, :, 0] *= 100 / 255
    light = lab[:, :, 0]
    gray = cv2.GaussianBlur(light, (3, 3), 0.65)
    gx, gy = (cv2.Sobel(gray, cv2.CV_32F, dx, 1 - dx, ksize=3, scale=0.125) for dx in [1, 0])
    grad = cv2.magnitude(gx, gy)
    lap = np.abs(cv2.Laplacian(gray, cv2.CV_32F))
    # Sample colour on both sides of the candidate boundary. An internal edge on a
    # patterned floor can have high gradient but low contrast across most of its outline.
    blur = lambda a: cv2.GaussianBlur(a, (0, 0), max(1.5, radius * 1.25))
    fg = mask.astype(np.float32)
    wt = blur(fg)
    mu_inner = blur(lab * fg[:, :, None]) / np.maximum(wt[:, :, None], 1e-5)
    mu_outer = blur(lab * (1 - fg[:, :, None])) / np.maximum(1 - wt[:, :, None], 1e-5)
    step = np.linalg.norm((mu_inner - mu_outer)[rim], axis=1)
    source = lab[inner]
    outside = lab[ring]
    ring_centre = np.median(outside, axis=0)
    ring_dist = np.linalg.norm(outside - ring_centre, axis=1)
    pixel_dist = np.linalg.norm(source - ring_centre, axis=1)
    step25, step50, step75 = np.percentile(step, [25, 50, 75])
    e50, e85, e95 = np.percentile(grad[inner], [50, 85, 95])
    out85 = np.percentile(grad[ring], 85)
    q05, q25, q50, q75, q95 = np.percentile(source[:, 0], [5, 25, 50, 75, 95])

    def orientation(area):
        x, y = gx[area], gy[area]
        return np.hypot(np.mean(x*x - y*y), np.mean(2*x*y)) / (1 + np.mean(x*x + y*y))

    return np.asarray([
        step25, step50, step75, step50 / (2 + e85), e50, e85, e95, out85,
        (1 + e85) / (1 + out85), orientation(inner), orientation(ring), q95-q05,
        np.linalg.norm(np.percentile(source[:, 1:], 90, axis=0) - np.percentile(source[:, 1:], 10, axis=0)),
        np.ptp(np.percentile(outside[:, 0], [5, 95])), q95-q75, q25-q05,
        np.linalg.norm(np.median(source, axis=0) - ring_centre),
        np.mean(pixel_dist <= max(4.0, np.percentile(ring_dist, 80))),
        np.mean(grad[inner] > max(2., out85)), np.percentile(lap[inner], 85), np.percentile(lap[ring], 85),
    ], dtype=np.float32)


def features(rgb, mask, bbox=None):
    if bbox is None:
        bbox = cv2.boundingRect(mask.astype(np.uint8))
    x, y, w, h = map(int, bbox)
    if w <= 0 or h <= 0:
        return None
    pad = max(6, round(min(w, h) * 0.28))
    sl = (slice(max(0, y-pad), y+h+pad), slice(max(0, x-pad), x+w+pad))
    return crop_features(rgb[sl], mask[sl])


class NonBrickHead:
    def __init__(self, spec):
        if spec["version"] != 1 or tuple(spec["features"]) != FEATURES:
            raise ValueError("Unknown non-brick feature schema")
        self.threshold = float(spec["threshold"])
        self.intercept = float(spec["intercept"])
        self.rate = float(spec["learningRate"])
        self.trees = [{k: np.asarray(v) for k, v in tree.items()} for tree in spec["trees"]]

    @classmethod
    def load(cls, root, artifact: str | Path | None = None):
        path = Path(artifact) if artifact is not None else (Path(root) / ARTIFACT)
        if not path.is_absolute():
            path = Path(root) / path
        return cls(json.loads(path.read_text()))

    def scores(self, rows: np.ndarray) -> np.ndarray:
        logits = np.full(len(rows), self.intercept)
        idx = np.arange(len(rows))
        for tree in self.trees:
            node = np.zeros(len(rows), dtype=np.int32)
            while True:
                active = tree["left"][node] >= 0
                if not np.any(active):
                    break
                k = node[active]
                left = rows[idx[active], tree["feature"][k]] <= tree["threshold"][k]
                node[active] = np.where(left, tree["left"][k], tree["right"][k])
            logits += self.rate * tree["value"][node]
        return 1 / (1 + np.exp(-np.clip(logits, -50, 50)))

    def predict(self, rgb, detections):
        rows, indices = [], []
        for i, det in enumerate(detections):
            if det.get("mask") is None:
                continue
            row = features(rgb, det["mask"], det.get("bbox"))
            if row is not None:
                rows.append(row)
                indices.append(i)
        scores = np.zeros(len(detections))
        if rows:
            scores[indices] = self.scores(np.asarray(rows))
        return scores
