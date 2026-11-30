"""Shape classification, scale voting and uncertainty for brick detections."""

from __future__ import annotations

import json
import math
import pickle
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import torch
from PIL import Image
from sklearn.pipeline import Pipeline
from transformers import AutoImageProcessor, AutoModel

OTHER = "other"
DEFAULT_BACKBONE = "facebook/dinov2-small"
SHAPE_WEIGHTS = Path("api/artifacts")


def load_parts(root: str | Path = ".") -> dict[str, dict[str, Any]]:
    data = json.loads((Path(root) / "catalog" / "parts.json").read_text(encoding="utf-8"))
    return {str(p["id"]): p for p in data["parts"]}


def footprint_key(part: dict[str, Any]) -> tuple[int, int, int]:
    w, d = sorted((int(part["w"]), int(part["d"])))
    return (w, d, len(part.get("cells", [])))


def ambiguity_groups(parts: dict[str, dict[str, Any]]) -> dict[str, list[str]]:
    groups: dict[tuple[int, int, int], list[str]] = {}
    for pid, part in parts.items():
        if part.get("kind") in {"brick", "plate", "tile"}:
            groups.setdefault(footprint_key(part), []).append(pid)
    out: dict[str, list[str]] = {}
    for ids in groups.values():
        kinds = {parts[x].get("kind") for x in ids}
        if len(ids) > 1 and len(kinds) > 1:
            for pid in ids:
                out[pid] = sorted(ids)
    return out


def contour_features(mask: np.ndarray) -> dict[str, float]:
    mask_u = mask.astype(np.uint8)
    area = float(mask_u.sum())
    contours, _ = cv2.findContours(mask_u, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours or area <= 0:
        return {"aspect": 1.0, "rot_aspect": 1.0, "solidity": 0.0, "extent": 0.0, "log_rel_area": -12.0, "fill_ratio": 0.0}
    contour = max(contours, key=cv2.contourArea)
    x, y, w, h = cv2.boundingRect(contour)
    aspect = max(w / max(1, h), h / max(1, w))
    hull = cv2.convexHull(contour)
    hull_area = max(1.0, float(cv2.contourArea(hull)))
    solidity = min(1.2, area / hull_area)
    extent = area / max(1.0, float(w * h))
    rot_aspect = aspect
    if len(contour) >= 5:
        rect = cv2.minAreaRect(contour)
        rw, rh = rect[1]
        if rw > 0 and rh > 0:
            rot_aspect = max(rw / rh, rh / rw)
    rel = area / float(mask.shape[0] * mask.shape[1])
    fill_ratio = area / max(1.0, float(cv2.contourArea(contour)))
    return {
        "aspect": float(aspect),
        "rot_aspect": float(rot_aspect),
        "solidity": float(solidity),
        "extent": float(extent),
        "log_rel_area": float(np.log(max(rel, 1e-8))),
        "fill_ratio": float(fill_ratio),
    }


def _bbox_slice(mask: np.ndarray, bbox: list[int] | tuple[int, int, int, int] | None = None) -> tuple[int, int, int, int] | None:
    h, w = mask.shape[:2]
    if bbox is not None and len(bbox) == 4:
        bx, by, bw, bh = int(bbox[0]), int(bbox[1]), int(bbox[2]), int(bbox[3])
        if bw > 0 and bh > 0:
            x0, y0 = max(0, bx), max(0, by)
            x1, y1 = min(w, bx + bw), min(h, by + bh)
            if x1 > x0 and y1 > y0 and np.any(mask[y0:y1, x0:x1]):
                return x0, y0, x1, y1
    ys, xs = np.nonzero(mask)
    if not len(xs):
        return None
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def rect_geometry(mask: np.ndarray, bbox: list[int] | tuple[int, int, int, int] | None = None) -> dict[str, float]:
    """Min-area-rectangle geometry of a full-image binary mask."""
    bounds = _bbox_slice(mask, bbox)
    if bounds is None:
        return {"long": 0.0, "short": 0.0, "aspect": 1.0, "rect_fill": 0.0, "circularity": 0.0}
    x0, y0, x1, y1 = bounds
    local = mask[y0:y1, x0:x1].astype(np.uint8)
    contours, _ = cv2.findContours(local, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return {"long": 0.0, "short": 0.0, "aspect": 1.0, "rect_fill": 0.0, "circularity": 0.0}
    contour = max(contours, key=cv2.contourArea)
    if len(contour) >= 5:
        _, (rw, rh), _ = cv2.minAreaRect(contour)
    else:
        rw, rh = float(x1 - x0), float(y1 - y0)
    long_side = float(max(rw, rh))
    short_side = float(max(min(rw, rh), 1e-3))
    area = float(local.sum())
    perimeter = max(1e-6, float(cv2.arcLength(contour, True)))
    return {
        "long": long_side,
        "short": short_side,
        "aspect": float(long_side / short_side),
        "rect_fill": float(area / max(1.0, long_side * short_side)),
        "circularity": float(4.0 * math.pi * area / (perimeter * perimeter)),
    }


def same_colour_ring(
    image: np.ndarray,
    mask: np.ndarray,
    bbox: list[int] | tuple[int, int, int, int] | None = None,
) -> dict[str, float | bool]:
    """Measure whether the surround just outside a small mask is the same colour.

    This is the physical signature of a stud on a larger same-coloured part.  The
    ring test is deliberately independent of the classifier's shape hypothesis.
    """
    bounds = _bbox_slice(mask, bbox)
    if bounds is None:
        return {"ring_same_colour": False, "ring_same_frac": 0.0, "ring_median_delta": 999.0, "ring_pixels": 0}
    x0, y0, x1, y1 = bounds
    # ring widths were tuned at a 1024 px long side; keep them proportional for larger uploads
    px = max(1.0, max(image.shape[:2]) / 1024)
    pad = int(round(8 * px))
    gx0, gy0 = max(0, x0 - pad), max(0, y0 - pad)
    gx1, gy1 = min(image.shape[1], x1 + pad), min(image.shape[0], y1 + pad)
    im = image[gy0:gy1, gx0:gx1]
    m = mask[gy0:gy1, gx0:gx1].astype(np.uint8)
    inner = cv2.erode(m, np.ones((3, 3), dtype=np.uint8), iterations=1).astype(bool)
    if inner.sum() < 4:
        inner = m.astype(bool)
    dilated = cv2.dilate(m, np.ones((5, 5), dtype=np.uint8), iterations=max(2, int(round(2 * px)))).astype(bool)
    ring = dilated & ~m.astype(bool)
    if int(inner.sum()) < 3 or int(ring.sum()) < 8:
        return {"ring_same_colour": False, "ring_same_frac": 0.0, "ring_median_delta": 999.0, "ring_pixels": int(ring.sum())}
    inner_med = np.median(im[inner].astype(np.float32), axis=0)
    ring_pix = im[ring].astype(np.float32)
    ring_med = np.median(ring_pix, axis=0)
    dists = np.linalg.norm(ring_pix - inner_med, axis=1)
    same_frac = float(np.mean(dists < 34.0))
    med_delta = float(np.linalg.norm(ring_med - inner_med))
    return {
        "ring_same_colour": bool(same_frac >= 0.55 or med_delta < 28.0),
        "ring_same_frac": same_frac,
        "ring_median_delta": med_delta,
        "ring_pixels": int(ring.sum()),
    }


def geom_vector(features: dict[str, float]) -> np.ndarray:
    return np.array(
        [
            features.get("aspect", 1.0),
            features.get("rot_aspect", 1.0),
            features.get("solidity", 0.0),
            features.get("extent", 0.0),
            features.get("log_rel_area", -10.0),
            features.get("fill_ratio", 0.0),
        ],
        dtype=np.float32,
    )


def prepare_crop(
    image: np.ndarray,
    mask: np.ndarray,
    bbox: list[int] | tuple[int, int, int, int] | None = None,
    size: int = 224,
    margin: float = 0.14,
) -> tuple[np.ndarray, dict[str, float]]:
    """Make the canonical square classifier crop from a full-image mask."""
    if bbox is None:
        ys, xs = np.nonzero(mask)
        if not len(xs):
            raise ValueError("empty mask")
        x0, x1 = int(xs.min()), int(xs.max()) + 1
        y0, y1 = int(ys.min()), int(ys.max()) + 1
    else:
        x0, y0, bw, bh = [int(v) for v in bbox]
        x1, y1 = x0 + bw, y0 + bh
    bw, bh = x1 - x0, y1 - y0
    side = int(math.ceil(max(bw, bh) * (1.0 + margin)))
    cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
    sx0 = int(math.floor(cx - side / 2))
    sy0 = int(math.floor(cy - side / 2))
    sx1, sy1 = sx0 + side, sy0 + side

    canvas = np.zeros((side, side, 3), dtype=np.uint8)
    cmask = np.zeros((side, side), dtype=bool)
    ix0, iy0 = max(0, sx0), max(0, sy0)
    ix1, iy1 = min(image.shape[1], sx1), min(image.shape[0], sy1)
    if ix1 > ix0 and iy1 > iy0:
        dx0, dy0 = ix0 - sx0, iy0 - sy0
        canvas[dy0 : dy0 + (iy1 - iy0), dx0 : dx0 + (ix1 - ix0)] = image[iy0:iy1, ix0:ix1]
        cmask[dy0 : dy0 + (iy1 - iy0), dx0 : dx0 + (ix1 - ix0)] = mask[iy0:iy1, ix0:ix1]
    # Use a neutral surround so the embedding represents the segmented object,
    # not the background family or lighting of a particular scene.
    canvas[~cmask] = 128
    # Shape recognition is intentionally colour-free: brick colour is random and
    # estimated by the separate colour stage, so chromatic illumination is a nuisance.
    grey3 = cv2.cvtColor(canvas, cv2.COLOR_RGB2GRAY)[:, :, None]
    canvas = np.repeat(grey3, 3, axis=2)
    crop = cv2.resize(canvas, (size, size), interpolation=cv2.INTER_LINEAR)
    mask_small = cv2.resize(cmask.astype(np.uint8), (size, size), interpolation=cv2.INTER_NEAREST).astype(bool)
    feats = contour_features(mask_small)
    return crop, feats


def prepare_reference_crop(image_rgba: np.ndarray, size: int = 224) -> tuple[np.ndarray, dict[str, float]]:
    rgba = image_rgba
    if rgba.shape[2] == 3:
        rgb, alpha = rgba, np.full(rgba.shape[:2], 255, dtype=np.uint8)
    else:
        rgb, alpha = rgba[:, :, :3], rgba[:, :, 3]
    mask = alpha > 20
    out = rgb.copy()
    out[~mask] = 128
    grey3 = cv2.cvtColor(out, cv2.COLOR_RGB2GRAY)[:, :, None]
    out = np.repeat(grey3, 3, axis=2)
    if out.shape[:2] != (size, size):
        out = cv2.resize(out, (size, size), interpolation=cv2.INTER_LINEAR)
        mask = cv2.resize(mask.astype(np.uint8), (size, size), interpolation=cv2.INTER_NEAREST).astype(bool)
    return out, contour_features(mask)


class DinoEmbedder:
    def __init__(self, model_id: str = DEFAULT_BACKBONE, device: str | None = None) -> None:
        self.model_id = model_id
        self.device = device or ("mps" if torch.backends.mps.is_available() else "cpu")
        self.processor = AutoImageProcessor.from_pretrained(model_id)
        self.model = AutoModel.from_pretrained(model_id).to(self.device).eval()

    @torch.no_grad()
    def embed(self, crops: list[np.ndarray], batch_size: int = 32) -> np.ndarray:
        if not crops:
            return np.empty((0, 0), dtype=np.float32)
        chunks: list[np.ndarray] = []
        for start in range(0, len(crops), batch_size):
            batch = crops[start : start + batch_size]
            inputs = self.processor(images=batch, return_tensors="pt").to(self.device)
            out = self.model(**inputs)
            emb = out.last_hidden_state[:, 0]
            emb = torch.nn.functional.normalize(emb, dim=-1)
            chunks.append(emb.detach().cpu().numpy().astype(np.float32))
        return np.concatenate(chunks, axis=0)


class NumpyMLP:
    """Small picklable two-layer MLP classifier used for frozen embeddings."""

    def __init__(self, w1: np.ndarray, b1: np.ndarray, w2: np.ndarray, b2: np.ndarray, classes: list[str]):
        self.w1 = w1.astype(np.float32)
        self.b1 = b1.astype(np.float32)
        self.w2 = w2.astype(np.float32)
        self.b2 = b2.astype(np.float32)
        self.classes_ = np.array(classes, dtype=object)

    def predict_proba(self, x: np.ndarray) -> np.ndarray:
        h = x @ self.w1 + self.b1
        h = np.maximum(h, 0.0)
        logits = h @ self.w2 + self.b2
        logits = logits - logits.max(axis=1, keepdims=True)
        p = np.exp(logits)
        p /= p.sum(axis=1, keepdims=True)
        return p.astype(np.float32)


class NumpyDeepMLP:
    """Picklable multi-layer LayerNorm+GELU(tanh) MLP for frozen embeddings."""

    def __init__(
        self,
        blocks: list[tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]],
        w_out: np.ndarray,
        b_out: np.ndarray,
        classes: list[str],
        eps: float = 1e-5,
    ):
        self.blocks = [
            (w.astype(np.float32), b.astype(np.float32), g.astype(np.float32), beta.astype(np.float32))
            for w, b, g, beta in blocks
        ]
        self.w_out = w_out.astype(np.float32)
        self.b_out = b_out.astype(np.float32)
        self.classes_ = np.array(classes, dtype=object)
        self.eps = float(eps)

    def predict_proba(self, x: np.ndarray) -> np.ndarray:
        h = x.astype(np.float32, copy=False)
        c = np.float32(np.sqrt(2.0 / np.pi))
        for w, b, gamma, beta in self.blocks:
            h = h @ w + b
            mean = h.mean(axis=1, keepdims=True)
            var = ((h - mean) ** 2).mean(axis=1, keepdims=True)
            h = (h - mean) / np.sqrt(var + self.eps) * gamma + beta
            h = np.float32(0.5) * h * (np.float32(1.0) + np.tanh(c * (h + np.float32(0.044715) * (h * h * h))))
        logits = h @ self.w_out + self.b_out
        logits = logits - logits.max(axis=1, keepdims=True)
        p = np.exp(logits)
        p /= p.sum(axis=1, keepdims=True)
        return p.astype(np.float32)


class NumpyEnsemble:
    """Picklable probability-averaging ensemble of pure-NumPy classifiers."""

    def __init__(self, members: list[Any], classes: list[str]):
        self.members = members
        self.classes_ = np.array(classes, dtype=object)

    def predict_proba(self, x: np.ndarray) -> np.ndarray:
        probs = None
        for member in self.members:
            p = member.predict_proba(x)
            probs = p if probs is None else (probs + p)
        assert probs is not None
        return (probs / float(len(self.members))).astype(np.float32)


@dataclass
class ShapePrediction:
    part: str
    candidates: list[dict[str, float | str]]
    confidence: float
    uncertain: bool
    other_prob: float
    top_prob: float
    margin: float
    scale_disagreement: float
    ambiguous: bool
    probs: dict[str, float]
    geometry_score: float = 1.0
    geometry_aspect_error: float = 0.0
    geometry_scale_error: float = 0.0
    geometry_long_error: float = 0.0
    geometry_pose: str = ""
    geometry_confident: bool = True
    oversized: bool = False
    odd_shape: bool = False
    stud_reject: bool = False
    measurement_ll: float = 0.0
    measurement_pose: str = ""
    measurement_long_err: float = 0.0
    measurement_short_err: float = 0.0
    measurement_agrees: bool = True
    measurement_used: bool = False
    top_down_ambiguous: bool = False
    fragment_uncertain: bool = False
    fragment_reject: bool = False
    min_proj_area_ratio: float = 1.0


class ShapeClassifier:
    def __init__(self, root: str | Path = ".", weights: str | Path = SHAPE_WEIGHTS, device: str | None = None) -> None:
        self.root = Path(root)
        self.weights = Path(weights)
        self.parts = load_parts(self.root)
        self.ambiguity = ambiguity_groups(self.parts)
        config_path = self.weights / "config.json"
        if not config_path.exists() and self.weights == SHAPE_WEIGHTS and (Path("weights/shape") / "config.json").exists():
            self.weights = Path("weights/shape")
            config_path = self.weights / "config.json"
        if not config_path.exists():
            raise FileNotFoundError(f"shape weights missing: {config_path}; run `make weights` after synthetic data is generated")
        self.config = json.loads(config_path.read_text(encoding="utf-8"))
        self.labels: list[str] = list(self.config["labels"])
        self.label_index = {x: i for i, x in enumerate(self.labels)}
        # A head trained on a class subset can only name its own labels; same-footprint
        # alternatives outside it would be appended with score 0, so drop them
        # (no-op for the full-catalogue head).
        self.ambiguity = {
            pid: [x for x in ids if x in self.label_index]
            for pid, ids in self.ambiguity.items()
            if pid in self.label_index and sum(1 for x in ids if x in self.label_index) > 1
        }
        self.kind = self.config.get("classifier", "prototype")
        self.thresholds = dict(self.config.get("thresholds", {}))
        self.size_config = dict(self.config.get("size_voting", {"enabled": False}))
        self.scale_config = dict(self.config.get("scale_estimator", {"enabled": False}))
        self.rerank_config = dict(self.config.get("measurement_rerank", {"enabled": False}))
        self.top_down_config = dict(self.config.get("top_down_ambiguity", {"enabled": False}))
        self.agreement_config = dict(self.config.get("agreement_confident", {"enabled": False}))
        self.segmentation_config = dict(self.config.get("segmentation", {}))
        self.fragment_guard_config = dict(self.config.get("fragment_guard", {"enabled": False}))
        self.geometry_config = {
            "enabled": True,
            "aspect_tolerance": 0.32,
            "scale_tolerance": 0.45,
            "strength": 0.5,
            "floor": 0.4,
            "min_score": 0.50,
            "oversize_long_studs": 8.9,
            "oversize_short_studs": 4.8,
            "oversize_area_studs": 28.8,
            "oversize_penalty": 1e-5,
            "odd_fill_below": 0.48,
            "stud_aspect_below": 1.80,
            "stud_fill_above": 0.55,
            "stud_min_diameter_studs": 0.20,
            "stud_max_diameter_studs": 1.40,
            "stud_boundary_delta_below": 45.0,
            "stud_ring_same_frac_above": 0.35,
            "long_aspect_threshold": 3.0,
            "long_max_error_studs": 1.0,
        } | dict(self.config.get("geometry_gate", {}))
        self._geometry_poses = {pid: self._candidate_poses(part) for pid, part in self.parts.items()}
        backbone = self.config.get("backbone", DEFAULT_BACKBONE)
        self.embedder = DinoEmbedder(backbone, device=device)
        self.prototype_matrix: np.ndarray | None = None
        self.head: Pipeline | None = None
        self.geom_mean = np.array(self.config.get("geom_mean", [0] * 6), dtype=np.float32)
        self.geom_scale = np.array(self.config.get("geom_scale", [1] * 6), dtype=np.float32)
        proto_path = self.weights / "prototypes.npz"
        if proto_path.exists():
            z = np.load(proto_path)
            self.prototype_matrix = z["prototypes"].astype(np.float32)
            self.prototype_labels = [str(x) for x in z["labels"]]
        knn_path = self.weights / "knn.npz"
        self.knn_embeddings: np.ndarray | None = None
        self.knn_labels: list[str] = []
        if knn_path.exists():
            kz = np.load(knn_path)
            self.knn_embeddings = kz["embeddings"].astype(np.float32)
            self.knn_labels = [str(x) for x in kz["labels"]]
        head_path = self.weights / "head.pkl"
        if self.kind == "head" and head_path.exists():
            with head_path.open("rb") as f:
                self.head = pickle.load(f)
        self.head_meas: Pipeline | None = None
        self.meas_mean = np.array(self.config.get("meas_mean", [0.0] * 12), dtype=np.float32)
        self.meas_scale = np.array(self.config.get("meas_scale", [1.0] * 12), dtype=np.float32)
        head_meas_path = self.weights / "head_meas.pkl"
        if head_meas_path.exists():
            with head_meas_path.open("rb") as f:
                self.head_meas = pickle.load(f)

    def embed_crops(self, crops: list[np.ndarray]) -> np.ndarray:
        return self.embedder.embed(crops, batch_size=int(self.config.get("batch_size", 32)))

    def _prototype_probs(self, embeddings: np.ndarray) -> np.ndarray:
        if self.prototype_matrix is None:
            raise RuntimeError("prototype weights missing")
        temp = float(self.config.get("prototype_temperature", 0.07))
        sims = embeddings @ self.prototype_matrix.T
        sims = sims / max(temp, 1e-4)
        sims = sims - sims.max(axis=1, keepdims=True)
        probs = np.exp(sims)
        probs /= probs.sum(axis=1, keepdims=True)
        # prototype_labels order is the saved label order
        return probs.astype(np.float32)

    def _knn_probs(self, embeddings: np.ndarray) -> np.ndarray:
        if self.knn_embeddings is None:
            raise RuntimeError("kNN weights missing")
        temp = float(self.config.get("knn_temperature", 0.08))
        k = int(self.config.get("knn_k", 5))
        train_y = np.array([self.label_index.get(x, -1) for x in self.knn_labels], dtype=np.int32)
        out = np.zeros((len(embeddings), len(self.labels)), dtype=np.float32)
        kk = min(k, len(self.knn_embeddings))
        all_sims = embeddings @ self.knn_embeddings.T
        for i, sims in enumerate(all_sims):
            inds = np.argpartition(-sims, kk - 1)[:kk]
            weights = np.exp(sims[inds] / max(temp, 1e-4))
            denom = float(weights.sum())
            for li, w in zip(train_y[inds], weights):
                if li >= 0:
                    out[i, li] += float(w) / max(denom, 1e-8)
        return out

    def _head_probs(self, embeddings: np.ndarray, geoms: np.ndarray) -> np.ndarray:
        if self.head is None:
            raise RuntimeError("head weights missing")
        gn = (geoms - self.geom_mean) / np.maximum(self.geom_scale, 1e-6)
        x = np.concatenate([embeddings, gn], axis=1).astype(np.float32)
        return self.head.predict_proba(x).astype(np.float32)

    def _head_meas_probs(self, embeddings: np.ndarray, geoms: np.ndarray, meas_vecs: np.ndarray) -> tuple[np.ndarray, list[str]]:
        if self.head_meas is None:
            raise RuntimeError("head_meas weights missing")
        gn = (geoms - self.geom_mean) / np.maximum(self.geom_scale, 1e-6)
        mn = np.where(
            meas_vecs[:, :1] > 0.5,
            (meas_vecs - self.meas_mean) / np.maximum(self.meas_scale, 1e-6),
            0.0,
        ).astype(np.float32)
        mn[:, 0] = meas_vecs[:, 0]
        x = np.concatenate([embeddings, gn, mn], axis=1).astype(np.float32)
        probs = self.head_meas.predict_proba(x).astype(np.float32)
        labels = [str(c) for c in self.head_meas.classes_]
        return probs, labels

    def predict_arrays(self, embeddings: np.ndarray, geoms: np.ndarray) -> tuple[np.ndarray, list[str]]:
        if self.kind == "head":
            probs = self._head_probs(embeddings, geoms)
            labels = [str(x) for x in self.head.classes_] if self.head is not None else self.labels
        elif self.kind == "knn":
            probs = self._knn_probs(embeddings)
            labels = self.labels
        else:
            probs = self._prototype_probs(embeddings)
            labels = list(getattr(self, "prototype_labels", self.labels))
        return probs, labels

    @staticmethod
    def probs_to_predictions(probs: np.ndarray, labels: list[str]) -> list[ShapePrediction]:
        out: list[ShapePrediction] = []
        other_i = labels.index(OTHER) if OTHER in labels else -1
        for row in probs:
            order = np.argsort(row)[::-1]
            top_i = int(order[0])
            second = float(row[order[1]]) if len(order) > 1 else 0.0
            top_prob = float(row[top_i])
            other_prob = float(row[other_i]) if other_i >= 0 else 0.0
            cat_order = [i for i in order if labels[int(i)] != OTHER]
            candidates = [
                {"part": labels[int(i)], "score": round(float(row[int(i)]), 4)}
                for i in cat_order[:5]
            ]
            out.append(
                ShapePrediction(
                    part=labels[top_i],
                    candidates=candidates,
                    confidence=top_prob,
                    uncertain=False,
                    other_prob=other_prob,
                    top_prob=top_prob,
                    margin=top_prob - second,
                    scale_disagreement=0.0,
                    ambiguous=False,
                    probs={labels[i]: float(row[i]) for i in range(len(labels))},
                )
            )
        return out

    def predict_crops(self, crops: list[np.ndarray], geoms: list[dict[str, float]]) -> list[ShapePrediction]:
        embeddings = self.embed_crops(crops)
        gm = np.stack([geom_vector(g) for g in geoms]).astype(np.float32) if geoms else np.empty((len(crops), 6), dtype=np.float32)
        probs, labels = self.predict_arrays(embeddings, gm)
        return self.probs_to_predictions(probs, labels)

    def candidate_scale(self, part: str, area: float) -> float:
        part_info = self.parts.get(part)
        if not part_info:
            return 0.0
        cells = max(1, len(part_info.get("cells", [])))
        return math.sqrt(max(1.0, area) / cells)

    @staticmethod
    def _candidate_poses(part: dict[str, Any]) -> list[tuple[float, float, str]]:
        """Plausible visible rectangles in stud units as (long, short, pose)."""
        w = float(part.get("w", 1))
        d = float(part.get("d", 1))
        # catalogue heights are plate units; one plate is 0.4 stud-pitches tall.
        height = max(0.35, float(part.get("h", 1)) * 0.4)
        poses: set[tuple[float, float, str]] = {(max(w, d), min(w, d), "top")}
        for horizontal in {w, d}:
            poses.add((max(horizontal, height), min(horizontal, height), "side"))
        return sorted(poses, key=lambda x: (x[0], x[1], x[2]))

    def candidate_geometry(self, part: str, rect: dict[str, float], scale: float) -> tuple[float, float, float, float, str]:
        if part not in self.parts or rect.get("long", 0.0) <= 0.0 or rect.get("short", 0.0) <= 0.0:
            return 1.0, 0.0, 0.0, 0.0, "unknown"
        aspect_tol = float(self.geometry_config.get("aspect_tolerance", 0.32))
        scale_tol = float(self.geometry_config.get("scale_tolerance", 0.45))
        observed_aspect = max(1e-3, float(rect.get("aspect", 1.0)))
        best = (0.0, 9.0, 9.0, 0.0, "none")
        for expected_long, expected_short, pose in self._geometry_poses.get(part, []):
            expected_aspect = max(expected_long, 1e-3) / max(expected_short, 1e-3)
            aspect_error = abs(math.log(observed_aspect / max(expected_aspect, 1e-3)))
            scale_error = 0.0
            long_error = 0.0
            if scale > 1e-6:
                long_scale = float(rect["long"]) / max(expected_long, 1e-3)
                short_scale = float(rect["short"]) / max(expected_short, 1e-3)
                estimated_scale = math.sqrt(max(long_scale, 1e-3) * max(short_scale, 1e-3))
                scale_error = abs(math.log(estimated_scale / scale))
                long_error = abs(float(rect["long"]) / scale - expected_long)
            score = math.exp(
                -0.5 * (aspect_error / max(aspect_tol, 1e-3)) ** 2
                -0.5 * (scale_error / max(scale_tol, 1e-3)) ** 2
            )
            if score > best[0]:
                best = (score, aspect_error, scale_error, long_error, pose)
        return best

    def apply_geometric_consistency(
        self,
        preds: list[ShapePrediction],
        rects: list[dict[str, float]],
        crop_geoms: list[dict[str, float]],
        ring_infos: list[dict[str, float | bool]],
        scale: float,
    ) -> dict[str, Any]:
        """Re-rank shapes by mask/photo-scale geometry and vet confident answers."""
        if not self.geometry_config.get("enabled", True) or not preds:
            return {"changed": 0, "oversized": 0, "stud_rejects": 0, "scale": scale}
        strength = float(self.geometry_config.get("strength", 0.5))
        floor = float(self.geometry_config.get("floor", 0.4))
        min_score = float(self.geometry_config.get("min_score", 0.50))
        oversize_long = float(self.geometry_config.get("oversize_long_studs", 8.9))
        oversize_short = float(self.geometry_config.get("oversize_short_studs", 4.8))
        oversize_area = float(self.geometry_config.get("oversize_area_studs", 28.8))
        oversize_penalty = float(self.geometry_config.get("oversize_penalty", 1e-5))
        odd_fill_below = float(self.geometry_config.get("odd_fill_below", 0.48))
        stud_aspect_below = float(self.geometry_config.get("stud_aspect_below", 1.80))
        stud_fill_above = float(self.geometry_config.get("stud_fill_above", 0.55))
        stud_min_d = float(self.geometry_config.get("stud_min_diameter_studs", 0.20))
        stud_max_d = float(self.geometry_config.get("stud_max_diameter_studs", 1.40))
        rectangular = {"brick", "plate", "tile"}
        explanatory = {"round", "curved", "slope", "slope-inverted", "cone"}
        changed = oversized_n = stud_n = 0
        for pred, rect, crop_geom, ring in zip(preds, rects, crop_geoms, ring_infos):
            geometry: dict[str, tuple[float, float, float, float, str]] = {}
            for pid in pred.probs:
                if pid in self.parts:
                    geometry[pid] = self.candidate_geometry(pid, rect, scale)
            max_geometry = max((v[0] for v in geometry.values()), default=1.0)
            long_studs = float(rect.get("long", 0.0)) / scale if scale > 1e-6 else 0.0
            short_studs = float(rect.get("short", 0.0)) / scale if scale > 1e-6 else 0.0
            oversized = bool(
                scale > 1e-6
                and (long_studs > oversize_long or short_studs > oversize_short or long_studs * short_studs > oversize_area)
            )
            diameter = long_studs
            small_round_footprint = bool(
                float(rect.get("aspect", 99.0)) < stud_aspect_below
                and float(rect.get("rect_fill", 0.0)) > stud_fill_above
                and scale > 1e-6
                and stud_min_d <= diameter <= stud_max_d
            )
            weak_round_boundary = bool(
                ring.get("ring_same_colour")
                or ring.get("inside_same_colour_parent")
                or float(ring.get("ring_median_delta", 999.0)) < float(self.geometry_config.get("stud_boundary_delta_below", 45.0))
                or float(ring.get("ring_same_frac", 0.0)) > float(self.geometry_config.get("stud_ring_same_frac_above", 0.35))
            )
            stud_like = bool(small_round_footprint and weak_round_boundary)
            adjusted_probs: dict[str, float] = {}
            for pid, prob in pred.probs.items():
                adjusted = float(prob)
                if pid in geometry:
                    rel = geometry[pid][0] / max(max_geometry, 1e-6)
                    adjusted *= max(floor, rel) ** strength
                    if oversized or stud_like:
                        adjusted *= oversize_penalty
                adjusted_probs[pid] = adjusted
            order = sorted(adjusted_probs, key=lambda pid: adjusted_probs[pid], reverse=True)
            old_part = pred.part
            best_catalog = next((pid for pid in order if pid in self.parts), None)
            if best_catalog is not None:
                pred.part = best_catalog
            pred.probs = adjusted_probs
            pred.candidates = [
                {"part": pid, "score": round(adjusted_probs[pid], 4)}
                for pid in order if pid != OTHER
            ][:5]
            chosen_prob = adjusted_probs.get(pred.part, 0.0)
            runner_up = max((adjusted_probs.get(pid, 0.0) for pid in order if pid != pred.part), default=0.0)
            pred.top_prob = chosen_prob
            pred.margin = chosen_prob - runner_up
            if pred.part in geometry:
                score, aspect_error, scale_error, long_error, pose = geometry[pred.part]
                pred.geometry_score = float(score)
                pred.geometry_aspect_error = float(aspect_error)
                pred.geometry_scale_error = float(scale_error)
                pred.geometry_long_error = float(long_error)
                pred.geometry_pose = pose
            else:
                pred.geometry_score = 0.0
                pred.geometry_pose = "none"
            kind = self.parts.get(pred.part, {}).get("kind", "")
            odd_geometry = bool(
                kind in rectangular
                and (
                    float(rect.get("rect_fill", 0.0)) < odd_fill_below
                    or float(crop_geom.get("solidity", 1.0)) < 0.55
                )
            )
            # Round/curved/slope families are allowed to explain non-rectangular masks.
            if kind in explanatory:
                odd_geometry = False
            pred.odd_shape = odd_geometry
            pred.oversized = oversized
            pred.stud_reject = stud_like
            pred.geometry_confident = bool(
                pred.part in self.parts
                and pred.geometry_score >= min_score
                and not oversized
                and not odd_geometry
                and not stud_like
                and not (
                    float(rect.get("aspect", 0.0)) >= float(self.geometry_config.get("long_aspect_threshold", 3.0))
                    and pred.geometry_long_error >= float(self.geometry_config.get("long_max_error_studs", 1.0))
                )
            )
            changed += int(pred.part != old_part)
            oversized_n += int(oversized)
            stud_n += int(stud_like)
        return {"changed": changed, "oversized": oversized_n, "stud_rejects": stud_n, "scale": scale}

    def apply_size_voting(
        self,
        preds: list[ShapePrediction],
        areas: list[float],
        ring_infos: list[dict[str, float | bool]] | None = None,
    ) -> dict[str, Any]:
        """Estimate one pixels-per-stud scale per photo and re-rank by footprint size."""
        if not self.size_config.get("enabled", False) or not preds:
            return {"scale": 0.0, "votes": 0, "changed": 0}
        votes: list[float] = []
        vote_values: list[float] = []
        for idx, (pred, area) in enumerate(zip(preds, areas)):
            ring = ring_infos[idx] if ring_infos is not None and idx < len(ring_infos) else {}
            # Same-colour-ring circular masks are usually studs on larger pieces, not
            # standalone 1x1 parts; their smaller visible diameter would bias the scale low.
            if ring.get("ring_same_colour") or ring.get("inside_same_colour_parent"):
                continue
            if pred.part in self.parts and pred.top_prob >= float(self.size_config.get("vote_min_prob", 0.35)):
                v = self.candidate_scale(pred.part, area)
                if v > 1:
                    votes.append(v)
                    vote_values.append(math.log(v))
        if len(votes) < int(self.size_config.get("min_votes", 4)):
            return {"scale": 0.0, "votes": len(votes), "changed": 0}
        initial = float(np.median(votes))
        central = [v for v in votes if abs(math.log(v / max(initial, 1e-6))) < 0.4]
        scale = float(np.median(central or votes))
        tolerance = float(self.size_config.get("log_tolerance", 0.24))
        strength = float(self.size_config.get("strength", 1.6))
        changed = 0
        for pred, area in zip(preds, areas):
            adjusted_probs: dict[str, float] = {}
            disagreements: dict[str, float] = {}
            for pid, prob in pred.probs.items():
                adjusted = float(prob)
                if pid in self.parts:
                    cand_scale = self.candidate_scale(pid, area)
                    disagreement = abs(math.log(max(cand_scale, 1e-3) / scale))
                    penalty = math.exp(-strength * max(0.0, disagreement - tolerance))
                    adjusted *= penalty
                    disagreements[pid] = disagreement
                adjusted_probs[pid] = adjusted
            order = sorted(adjusted_probs, key=lambda pid: adjusted_probs[pid], reverse=True)
            old_part = pred.part
            pred.probs = adjusted_probs
            pred.candidates = [
                {"part": pid, "score": round(adjusted_probs[pid], 4)}
                for pid in order if pid != OTHER
            ][:5]
            best_catalog = next((pid for pid in order if pid in self.parts), None)
            chosen_scale_dis = 0.0
            if best_catalog is not None:
                chosen_scale_dis = disagreements.get(best_catalog, 0.0)
                # Keep the best catalogue hypothesis here; final rejection may still
                # turn it into "other" if the other/background score is stronger.
                pred.part = best_catalog
            pred.scale_disagreement = chosen_scale_dis
            chosen_prob = adjusted_probs.get(pred.part, 0.0)
            pred.top_prob = chosen_prob
            runner_up = max((adjusted_probs.get(pid, 0.0) for pid in order if pid != pred.part), default=0.0)
            pred.margin = chosen_prob - runner_up
            if pred.part != old_part:
                changed += 1
        return {"scale": scale, "votes": len(votes), "changed": changed}

    def finalize_predictions(self, preds: list[ShapePrediction]) -> None:
        reject_below = float(self.thresholds.get("reject_catalog_below", 0.22))
        other_wins_margin = float(self.thresholds.get("other_wins_margin", 0.0))
        prob_uncertain = float(self.thresholds.get("uncertain_prob_below", 0.42))
        margin_uncertain = float(self.thresholds.get("uncertain_margin_below", 0.12))
        scale_uncertain = float(self.thresholds.get("uncertain_scale_disagreement", 0.42))
        ambiguity_confident = float(self.thresholds.get("ambiguity_confident_prob", 0.82))
        prob_uncertain_agree = self.thresholds.get("uncertain_prob_below_agree")
        prob_uncertain_small = self.thresholds.get("uncertain_prob_below_small")
        small_max_cells = int(self.thresholds.get("small_part_max_cells", 2))
        frag_guard_on = bool(self.fragment_guard_config.get("enabled", False))
        small_other_margin = (
            self.fragment_guard_config.get("small_part_other_margin")
            if frag_guard_on
            else None
        )
        small_reject_below = (
            self.fragment_guard_config.get("small_part_reject_below")
            if frag_guard_on
            else None
        )
        for pred in preds:
            catalog_entries = [(pid, p) for pid, p in pred.probs.items() if pid in self.parts]
            if catalog_entries:
                best_pid, best_cat_prob = max(catalog_entries, key=lambda x: x[1])
            else:
                best_pid, best_cat_prob = OTHER, 0.0
            cat_sorted = sorted(catalog_entries, key=lambda x: x[1], reverse=True)
            pred.top_prob = best_cat_prob
            second_cat = cat_sorted[1][1] if len(cat_sorted) > 1 else 0.0
            pred.margin = best_cat_prob - second_cat
            eff_other_margin = other_wins_margin
            eff_reject_below = reject_below
            cand_cells = len(self.parts.get(best_pid, {}).get("cells", []) or [0, 0, 0])
            if frag_guard_on and cand_cells <= small_max_cells:
                if small_other_margin is not None:
                    eff_other_margin = float(small_other_margin)
                if small_reject_below is not None:
                    eff_reject_below = max(eff_reject_below, float(small_reject_below))
            rejected = (
                pred.other_prob >= best_cat_prob + eff_other_margin
                or best_cat_prob < eff_reject_below
                or pred.oversized
                or pred.stud_reject
                or (frag_guard_on and pred.fragment_reject)
            )
            if rejected:
                pred.part = OTHER
            elif pred.part == OTHER:
                pred.part = best_pid
            ambiguous_ids = self.ambiguity.get(pred.part, [])
            if ambiguous_ids:
                group_scores = {pid: pred.probs.get(pid, 0.0) for pid in ambiguous_ids}
                present = {str(c["part"]) for c in pred.candidates}
                for pid, score in sorted(group_scores.items(), key=lambda x: x[1], reverse=True):
                    if pid not in present:
                        entry = {"part": pid, "score": round(score, 4)}
                        if len(pred.candidates) < 5:
                            pred.candidates.append(entry)
                        else:
                            # Same-footprint brick/plate/tile alternatives are mandatory:
                            # replace the weakest non-group candidate rather than omitting them.
                            group_set = set(ambiguous_ids)
                            replace_i = next((i for i in range(len(pred.candidates) - 1, -1, -1) if str(pred.candidates[i]["part"]) not in group_set), None)
                            if replace_i is not None and float(pred.candidates[replace_i]["score"]) < score:
                                pred.candidates[replace_i] = entry
                        present.add(pid)
                pred.ambiguous = len([p for p, s in group_scores.items() if s > 0.03]) > 1
            scale_bad = pred.scale_disagreement > scale_uncertain
            ambiguous_uncertain = pred.ambiguous and pred.top_prob < ambiguity_confident
            meas_bad = bool(self.agreement_config.get("enabled", False) and not pred.measurement_agrees)
            td_ambig = bool(pred.top_down_ambiguous)
            frag_unc = bool(frag_guard_on and pred.fragment_uncertain)
            measured_ok = bool(pred.measurement_used and pred.measurement_agrees and pred.geometry_confident)
            prob_floor = (
                min(prob_uncertain, float(prob_uncertain_agree))
                if (prob_uncertain_agree is not None and measured_ok)
                else prob_uncertain
            )
            if prob_uncertain_small is not None and len(self.parts.get(pred.part, {}).get("cells", []) or [0, 0, 0]) <= small_max_cells:
                prob_floor = max(prob_floor, float(prob_uncertain_small))
            pred.uncertain = bool(
                rejected is False
                and (
                    pred.top_prob < prob_floor
                    or pred.margin < margin_uncertain
                    or scale_bad
                    or ambiguous_uncertain
                    or not pred.geometry_confident
                    or meas_bad
                    or td_ambig
                    or frag_unc
                )
            )
            if rejected:
                pred.uncertain = True
            confidence = min(pred.top_prob, best_cat_prob if not rejected else pred.other_prob)
            if scale_bad:
                confidence *= 0.82
            if not pred.geometry_confident:
                confidence *= 0.82
            if ambiguous_uncertain:
                confidence *= 0.86
            if meas_bad:
                confidence *= 0.80
            if td_ambig:
                confidence *= 0.82
            if frag_unc:
                confidence *= 0.80
            pred.confidence = round(float(max(0.0, min(1.0, confidence))), 3)

    def apply_measurement_stage(
        self,
        arr: np.ndarray,
        valid_dets: list[dict[str, Any]],
        preds: list[ShapePrediction],
        rects: list[dict[str, float]],
        geoms: list[dict[str, float]],
        ring_infos: list[dict[str, float | bool]],
        embeddings: np.ndarray | None = None,
    ) -> dict[str, Any]:
        """Run multi-clue perspective scale estimation, physical measurement rerank, and top-down ambiguity."""
        from api.measure import (
            estimate_photo_scale,
            is_top_down_brick_plate_ambiguous,
            measure_detection,
            measurement_feature_vector,
            min_projection_dims,
            score_candidate_measurement,
        )

        stud_list: list[dict[str, Any]] = []
        for v_idx, det in enumerate(valid_dets):
            for st in det.get("studs") or []:
                s_copy = dict(st)
                s_copy["parent_idx"] = v_idx
                stud_list.append(s_copy)

        photo_scale = estimate_photo_scale(
            arr.shape[:2],
            valid_dets,
            rects,
            preds,
            self.parts,
            stud_candidates=stud_list,
            ring_infos=ring_infos,
            config=self.scale_config,
        )
        if not photo_scale.reliable:
            return {
                "reliable": False,
                "s0": float(photo_scale.s0),
                "rel_mad": float(photo_scale.rel_mad),
                "n_inliers": int(photo_scale.n_inliers),
                "perspective_used": False,
                "reranked": 0,
                "top_down_ambiguous": 0,
            }

        measurements = []
        for v_idx, (det, rect) in enumerate(zip(valid_dets, rects)):
            det_studs = [dict(st, parent_idx=v_idx) for st in (det.get("studs") or [])]
            meas = measure_detection(arr, det["mask"].astype(bool), rect, photo_scale, det_studs=det_studs, bbox=det.get("bbox"))
            measurements.append(meas)

        rerank_enabled = bool(self.rerank_config.get("enabled", False))
        mode = str(self.rerank_config.get("mode", "rule"))
        changed = 0
        td_count = 0

        if rerank_enabled and mode == "head" and self.head_meas is not None and embeddings is not None and len(preds):
            g_arr = np.stack([geom_vector(g) for g in geoms], axis=0)
            # Option B was trained on GT masks without SAM stud masks; keep that feature at its training value.
            m_arr = np.stack([measurement_feature_vector(m, include_sam_studs=False) for m in measurements], axis=0)
            new_probs_arr, new_labels = self._head_meas_probs(embeddings, g_arr, m_arr)
            new_preds = self.probs_to_predictions(new_probs_arr, new_labels)
            for pred, npred in zip(preds, new_preds):
                if npred.part != pred.part:
                    changed += 1
                pred.part = npred.part
                pred.probs = npred.probs
                pred.candidates = npred.candidates
                pred.other_prob = npred.other_prob
                pred.top_prob = npred.top_prob
                pred.margin = npred.margin

        # Optional rule-based measurement rerank (Option A, or hybrid if mode=="head" with rule_weight>0)
        rule_weight = float(
            self.rerank_config.get("weight", 0.45)
            if (rerank_enabled and mode == "rule")
            else self.rerank_config.get("rule_weight", 0.0)
        )
        other_ll_base = float(self.rerank_config.get("other_ll_base", -1.4))
        renorm = bool(self.rerank_config.get("renormalize", True))
        min_score = float(self.geometry_config.get("min_score", 0.50))
        oversize_long = float(self.geometry_config.get("oversize_long_studs", 8.9))
        oversize_short = float(self.geometry_config.get("oversize_short_studs", 4.8))
        oversize_area = float(self.geometry_config.get("oversize_area_studs", 28.8))
        odd_fill_below = float(self.geometry_config.get("odd_fill_below", 0.48))
        stud_aspect_below = float(self.geometry_config.get("stud_aspect_below", 1.80))
        stud_fill_above = float(self.geometry_config.get("stud_fill_above", 0.55))
        stud_min_d = float(self.geometry_config.get("stud_min_diameter_studs", 0.20))
        stud_max_d = float(self.geometry_config.get("stud_max_diameter_studs", 1.40))
        stud_ring_same = float(self.geometry_config.get("stud_ring_same_frac_above", 0.35))
        stud_b_delta = float(self.geometry_config.get("stud_boundary_delta_below", 45.0))
        rectangular = {"brick", "plate", "tile"}
        explanatory = {"round", "curved", "slope", "slope-inverted", "arch", "wheel", "cone", "dish"}
        frag_guard_on = bool(self.fragment_guard_config.get("enabled", False))
        frag_unc_area_ratio = float(self.fragment_guard_config.get("uncertain_min_area_ratio", 0.58))
        frag_unc_long_ratio = float(self.fragment_guard_config.get("uncertain_min_long_ratio", 0.65))
        frag_rej_area_ratio = self.fragment_guard_config.get("reject_min_area_ratio")
        frag_rej_abs_area = self.fragment_guard_config.get("reject_abs_area_studs")
        frag_rej_same_ring = bool(self.fragment_guard_config.get("reject_same_ring_small", False))
        frag_rej_same_ring_area = float(self.fragment_guard_config.get("reject_same_ring_max_area", 1.15))

        for pred, meas, rect, crop_geom, ring in zip(preds, measurements, rects, geoms, ring_infos):
            old_part = pred.part
            ll_map: dict[str, tuple[float, str, float, float, bool]] = {}
            for pid in pred.probs:
                if pid in self.parts:
                    ll_map[pid] = score_candidate_measurement(self.parts[pid], meas, self.rerank_config)

            oversized = bool(
                meas.long_studs > oversize_long
                or meas.short_studs > oversize_short
                or meas.area_studs > oversize_area
            )
            stud_like = bool(
                (ring.get("ring_same_colour") or ring.get("inside_same_colour_parent"))
                and float(rect.get("aspect", 9.0)) <= stud_aspect_below
                and float(rect.get("rect_fill", 0.0)) >= stud_fill_above
                and stud_min_d <= meas.long_studs <= stud_max_d
                and (
                    float(ring.get("ring_same_frac", 0.0)) >= stud_ring_same
                    or float(ring.get("ring_median_delta", 999.0)) <= stud_b_delta
                )
            )

            if rerank_enabled and rule_weight > 0.0:
                log_scores: dict[str, float] = {}
                for pid, prob in pred.probs.items():
                    lp = math.log(max(float(prob), 1e-6))
                    if pid in ll_map:
                        ll = ll_map[pid][0]
                        if oversized or stud_like:
                            ll -= 8.0
                        log_scores[pid] = lp + rule_weight * ll
                    else:
                        log_scores[pid] = lp + rule_weight * other_ll_base
                if renorm:
                    m_lp = max(log_scores.values())
                    exps = {pid: math.exp(val - m_lp) for pid, val in log_scores.items()}
                    denom = max(sum(exps.values()), 1e-12)
                    new_probs = {pid: val / denom for pid, val in exps.items()}
                else:
                    new_probs = {pid: float(pred.probs[pid]) * math.exp(rule_weight * (ll_map[pid][0] if pid in ll_map else other_ll_base)) for pid in pred.probs}
                order = sorted(new_probs, key=lambda pid: new_probs[pid], reverse=True)
                pred.probs = new_probs
                pred.other_prob = float(new_probs.get(OTHER, pred.other_prob))
                pred.candidates = [
                    {"part": pid, "score": round(float(new_probs[pid]), 4)}
                    for pid in order if pid != OTHER
                ][:5]
                best_cat = next((pid for pid in order if pid in self.parts), None)
                if best_cat is not None:
                    pred.part = best_cat
                chosen_prob = float(new_probs.get(pred.part, 0.0))
                runner_up = max((float(new_probs.get(pid, 0.0)) for pid in order if pid != pred.part), default=0.0)
                pred.top_prob = chosen_prob
                pred.margin = chosen_prob - runner_up
                if pred.part != old_part:
                    changed += 1

            meas_part = pred.part if pred.part in ll_map else max(ll_map, key=lambda pid: float(pred.probs.get(pid, 0.0)), default=None)
            if meas_part is not None:
                ll, pose, lerr, serr, agrees = ll_map[meas_part]
                pred.measurement_ll = float(ll)
                pred.measurement_pose = pose
                pred.measurement_long_err = float(lerr)
                pred.measurement_short_err = float(serr)
                pred.measurement_agrees = bool(agrees)
                pred.measurement_used = bool(meas.local_scale > 1e-6 and meas.long_studs > 0.0)
                pred.geometry_pose = pose
                pred.geometry_long_error = float(lerr)
                pred.geometry_score = float(math.exp(max(-8.0, 0.35 * ll)))
                pred.scale_disagreement = float(max(lerr, serr) / max(1.0, float(max(int(self.parts[meas_part]["w"]), int(self.parts[meas_part]["d"])))))
            else:
                pred.measurement_agrees = False
                pred.geometry_score = 0.0

            kind = self.parts.get(pred.part, {}).get("kind", "")
            part_info = self.parts.get(pred.part, {})
            is_l_shape = bool(part_info and len(part_info.get("cells") or []) < int(part_info.get("w", 1)) * int(part_info.get("d", 1)))
            odd_geometry = bool(
                kind in rectangular
                and not is_l_shape
                and (
                    float(rect.get("rect_fill", 0.0)) < odd_fill_below
                    or float(crop_geom.get("solidity", 1.0)) < 0.55
                )
            )
            if kind in explanatory:
                odd_geometry = False
            if frag_guard_on and pred.part in self.parts and meas.local_scale > 1e-6:
                min_proj_a, min_proj_l = min_projection_dims(part_info)
                area_ratio = meas.area_studs / max(0.12, min_proj_a)
                long_ratio = meas.long_studs / max(0.5, min_proj_l)
                pred.min_proj_area_ratio = float(area_ratio)
                if area_ratio < frag_unc_area_ratio or long_ratio < frag_unc_long_ratio:
                    pred.fragment_uncertain = True
                if frag_rej_area_ratio is not None and area_ratio < float(frag_rej_area_ratio):
                    pred.fragment_reject = True
                if frag_rej_abs_area is not None and meas.area_studs < float(frag_rej_abs_area):
                    pred.fragment_reject = True
                if frag_rej_same_ring and meas.area_studs <= frag_rej_same_ring_area and (
                    ring.get("ring_same_colour") or ring.get("inside_same_colour_parent")
                ):
                    pred.fragment_reject = True
            pred.oversized = oversized
            pred.stud_reject = stud_like
            pred.odd_shape = odd_geometry
            pred.geometry_confident = bool(
                pred.part in self.parts
                and pred.geometry_score >= min_score
                and not oversized
                and not odd_geometry
                and not stud_like
            )

            if bool(self.top_down_config.get("enabled", False)) and pred.part in self.ambiguity:
                amb_ids = self.ambiguity[pred.part]
                brick_id = next((pid for pid in amb_ids if self.parts.get(pid, {}).get("kind") == "brick"), None)
                plate_id = next((pid for pid in amb_ids if self.parts.get(pid, {}).get("kind") == "plate"), None)
                if brick_id and plate_id:
                    bp = float(pred.probs.get(brick_id, 0.0))
                    pp = float(pred.probs.get(plate_id, 0.0))
                    if is_top_down_brick_plate_ambiguous(meas, self.parts[pred.part], pred.measurement_pose, bp, pp, self.top_down_config):
                        pred.top_down_ambiguous = True
                        pred.ambiguous = True
                        td_count += 1

        return {
            "reliable": True,
            "s0": float(photo_scale.s0),
            "ax": float(photo_scale.ax),
            "ay": float(photo_scale.ay),
            "rel_mad": float(photo_scale.rel_mad),
            "n_inliers": int(photo_scale.n_inliers),
            "n_sources": dict(photo_scale.n_sources),
            "perspective_used": bool(photo_scale.perspective_used),
            "reranked": changed,
            "top_down_ambiguous": td_count,
        }

    def classify_detections(self, image: Image.Image, detections: list[dict[str, Any]]) -> dict[str, Any]:
        crops: list[np.ndarray] = []
        geoms: list[dict[str, float]] = []
        rects: list[dict[str, float]] = []
        ring_infos: list[dict[str, float | bool]] = []
        arr = np.asarray(image.convert("RGB"))
        valid_indices: list[int] = []
        for i, det in enumerate(detections):
            mask = det.get("mask")
            if mask is None or not np.any(mask):
                continue
            mask_bool = mask.astype(bool)
            try:
                crop, feats = prepare_crop(arr, mask_bool, det.get("bbox"))
            except Exception:
                continue
            crops.append(crop)
            geoms.append(feats)
            bbox = det.get("bbox")
            rects.append(rect_geometry(mask_bool, bbox=bbox))
            ring_info = same_colour_ring(arr, mask_bool, bbox=bbox)
            ring_info["inside_same_colour_parent"] = bool(det.get("feature", {}).get("inside_same_colour_parent", False))
            ring_infos.append(ring_info)
            valid_indices.append(i)
        start = time.perf_counter()
        embeddings: np.ndarray | None = None
        if crops:
            embeddings = self.embed_crops(crops)
            g_arr = np.stack([geom_vector(g) for g in geoms], axis=0)
            probs, labels = self.predict_arrays(embeddings, g_arr)
            preds = self.probs_to_predictions(probs, labels)
        else:
            preds = []
        embedding_s = time.perf_counter() - start
        areas = [float(detections[i].get("area", np.sum(detections[i].get("mask", [])))) for i in valid_indices]
        valid_dets = [detections[i] for i in valid_indices]
        measurement_info: dict[str, Any] | None = None
        if bool(self.scale_config.get("enabled", False)):
            measurement_info = self.apply_measurement_stage(
                arr, valid_dets, preds, rects, geoms, ring_infos, embeddings=embeddings
            )
        if measurement_info is not None and measurement_info.get("reliable"):
            if not bool(self.rerank_config.get("enabled", False)):
                # scale_estimator-only ablation: feed improved scale into existing geometry/size checks
                est_s = float(measurement_info.get("s0", 0.0))
                scale_info = {"scale": est_s, "votes": int(measurement_info.get("n_inliers", 0)), "changed": 0}
                geometry_info = self.apply_geometric_consistency(preds, rects, geoms, ring_infos, est_s)
            else:
                scale_info = {
                    "scale": float(measurement_info.get("s0", 0.0)),
                    "votes": int(measurement_info.get("n_inliers", 0)),
                    "changed": int(measurement_info.get("reranked", 0)),
                }
                geometry_info = measurement_info
        else:
            scale_info = self.apply_size_voting(preds, areas, ring_infos)
            geometry_info = self.apply_geometric_consistency(
                preds,
                rects,
                geoms,
                ring_infos,
                float(scale_info.get("scale", 0.0)),
            )
        self.finalize_predictions(preds)
        for idx, pred in zip(valid_indices, preds):
            det = detections[idx]
            det["shape"] = pred
        out = {"count": len(preds), "embedding_s": embedding_s, "scale": scale_info, "geometry": geometry_info}
        if measurement_info is not None:
            out["measurement"] = measurement_info
        return out
