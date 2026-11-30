"""Photo-level scale estimation (with perspective) and per-brick physical measurements.

All 23 target MVP classes are rectangular bricks and plates determined by
(long_studs, short_studs, height_class). This module measures those quantities
from SAM raw masks + brick masks + RGB crops and combines them with the DINOv2
shape head. Every stage is gated by config switches so each change can be
ablated cleanly.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any

import cv2
import numpy as np


STUD_DIAM_TO_PITCH = 0.62  # physical 4.8/8.0=0.60; calibrated slightly higher for SAM rims
PLATE_HEIGHT_STUDS = 0.40
BRICK_HEIGHT_STUDS = 1.20


@dataclass
class PhotoScale:
    s0: float = 0.0
    ax: float = 0.0
    ay: float = 0.0
    width: int = 1
    height: int = 1
    reliable: bool = False
    perspective_used: bool = False
    rel_mad: float = 1.0
    n_inliers: int = 0
    n_sources: dict[str, int] = field(default_factory=dict)

    def at(self, cx: float, cy: float) -> float:
        if self.s0 <= 1e-6:
            return 0.0
        if not self.perspective_used:
            return self.s0
        nx = cx / max(1.0, float(self.width)) - 0.5
        ny = cy / max(1.0, float(self.height)) - 0.5
        val = self.s0 + self.ax * nx + self.ay * ny
        return float(max(0.55 * self.s0, min(1.65 * self.s0, val)))


@dataclass
class BrickMeasurement:
    local_scale: float = 0.0
    long_px: float = 0.0
    short_px: float = 0.0
    long_studs: float = 0.0
    short_studs: float = 0.0
    area_studs: float = 0.0
    aspect: float = 1.0
    rect_fill: float = 0.0
    circularity: float = 0.0
    sam_stud_count: int = 0
    sam_span_long: float = 0.0
    sam_span_short: float = 0.0
    img_stud_count: int = 0
    side_wall_studs: float = 0.0
    side_wall_contrast: float = 0.0
    top_long_studs: float = 0.0
    top_short_studs: float = 0.0
    cx: float = 0.0
    cy: float = 0.0
    angle: float = 0.0


def extract_stud_candidates(
    raw_items: list[Any],
    detections: list[dict[str, Any]],
    image_shape: tuple[int, int],
) -> list[dict[str, Any]]:
    """Extract circular stud-like masks from SAM's raw proposals before they are discarded.

    Only keeps compact, roughly circular raw masks that lie inside (or overlap >= 65% with)
    a kept brick detection and are strictly smaller than that detection (<= 35% of parent area).
    """
    if not raw_items or not detections:
        return []
    h, w = image_shape[:2]
    label_map = np.full((h, w), -1, dtype=np.int32)
    det_areas = np.zeros(len(detections), dtype=np.float32)
    for idx, det in enumerate(detections):
        mask = det.get("mask")
        if mask is None or not np.any(mask):
            continue
        label_map[mask] = idx
        det_areas[idx] = float(det.get("area", int(mask.sum())))

    # Deduplicate stud candidates by centroid proximity inside each parent detection
    candidates: list[dict[str, Any]] = []
    min_area = max(12.0, (max(h, w) / 1024.0) ** 2 * 14.0)
    max_area = (max(h, w) * 0.08) ** 2

    for item in raw_items:
        area = float(getattr(item, "area", 0))
        if area < min_area or area > max_area:
            continue
        bx, by, bw, bh = item.bbox
        if bw <= 2 or bh <= 2:
            continue
        aspect = max(bw / bh, bh / bw)
        if aspect > 1.60:
            continue
        rect_fill = area / max(1.0, float(bw * bh))
        if rect_fill < 0.52 or rect_fill > 0.96:
            continue
        ox, oy = item.origin
        mh, mw = item.mask.shape
        lx, ly, lw, lh = item.bbox_local
        sub_mask = item.mask[ly : ly + lh, lx : lx + lw]
        gy0, gy1 = oy + ly, oy + ly + lh
        gx0, gx1 = ox + lx, ox + lx + lw
        if gy0 < 0 or gx0 < 0 or gy1 > h or gx1 > w:
            continue
        parent_vals = label_map[gy0:gy1, gx0:gx1][sub_mask]
        valid = parent_vals[parent_vals >= 0]
        if len(valid) < 0.65 * area:
            continue
        parent_idx = int(np.bincount(valid).argmax())
        if area > 0.42 * det_areas[parent_idx]:
            continue
        # Check circularity via contour
        cnts, _ = cv2.findContours(sub_mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not cnts:
            continue
        cnt = max(cnts, key=cv2.contourArea)
        peri = float(cv2.arcLength(cnt, True))
        circ = float(4.0 * math.pi * area / max(1e-6, peri * peri))
        if circ < 0.58:
            continue
        # Equivalent diameter from area (more robust to slight tilt than max(bw, bh))
        eq_diam = 2.0 * math.sqrt(area / math.pi)
        cx = gx0 + lw * 0.5
        cy = gy0 + lh * 0.5
        candidates.append(
            {
                "cx": float(cx),
                "cy": float(cy),
                "diameter": float(eq_diam),
                "area": float(area),
                "circularity": float(circ),
                "score": float(getattr(item, "score", 1.0)),
                "parent_idx": parent_idx,
            }
        )

    # NMS duplicate stud candidates from overlapping SAM tiles / points
    candidates.sort(key=lambda c: (c["circularity"] * c["score"]), reverse=True)
    kept: list[dict[str, Any]] = []
    by_parent: dict[int, list[dict[str, Any]]] = {}
    for cand in candidates:
        p = cand["parent_idx"]
        prev = by_parent.setdefault(p, [])
        dup = False
        for other in prev:
            dist = math.hypot(cand["cx"] - other["cx"], cand["cy"] - other["cy"])
            if dist < 0.55 * min(cand["diameter"], other["diameter"]):
                dup = True
                break
        if not dup:
            prev.append(cand)
            kept.append(cand)
    return kept


def _weighted_median(values: np.ndarray, weights: np.ndarray) -> float:
    order = np.argsort(values)
    v = values[order]
    w = weights[order]
    cdf = np.cumsum(w)
    half = 0.5 * cdf[-1]
    idx = int(np.searchsorted(cdf, half))
    return float(v[min(idx, len(v) - 1)])


def _log_kde_mode(values: np.ndarray, weights: np.ndarray, sigma: float = 0.11) -> float:
    logv = np.log(np.maximum(values, 1e-3))
    grid = np.linspace(float(logv.min()), float(logv.max()), max(64, min(256, len(logv) * 4)))
    diff = (grid[:, None] - logv[None, :]) / sigma
    dens = np.exp(-0.5 * diff * diff) @ weights
    best_u = float(grid[int(np.argmax(dens))])
    return float(math.exp(best_u))


def _fit_huber_plane(nx: np.ndarray, ny: np.ndarray, s: np.ndarray, w: np.ndarray, s0: float) -> tuple[float, float, float]:
    X = np.stack([np.ones_like(nx), nx, ny], axis=1)
    cur_w = w.copy()
    coef = np.array([s0, 0.0, 0.0], dtype=np.float64)
    ridge = np.diag([0.0, 0.25, 0.25])
    for _ in range(6):
        Xw = X * cur_w[:, None]
        A = Xw.T @ X + ridge
        b = Xw.T @ s
        try:
            coef = np.linalg.solve(A, b)
        except np.linalg.LinAlgError:
            break
        resid = np.abs(s - X @ coef)
        delta = max(0.05 * s0, float(np.median(resid)) * 1.35)
        huber = np.where(resid <= delta, 1.0, delta / np.maximum(resid, 1e-6))
        cur_w = w * huber
    c0, ax, ay = float(coef[0]), float(coef[1]), float(coef[2])
    # Clamp gradient magnitude so noisy edge points cannot extrapolate wildly
    grad = math.hypot(ax, ay)
    max_grad = 0.45 * max(s0, 1.0)
    if grad > max_grad:
        k = max_grad / grad
        ax *= k
        ay *= k
    return c0, ax, ay


def estimate_photo_scale(
    image_shape: tuple[int, int],
    detections: list[dict[str, Any]],
    rects: list[dict[str, float]],
    preds: list[Any],
    parts: dict[str, dict[str, Any]],
    stud_candidates: list[dict[str, Any]] | None = None,
    ring_infos: list[dict[str, float | bool]] | None = None,
    config: dict[str, Any] | None = None,
) -> PhotoScale:
    """Estimate px_per_stud (global + optional perspective plane) from multi-source clues."""
    cfg = config or {}
    h, w = image_shape[:2]
    use_studs = bool(cfg.get("use_studs", True))
    use_spacing = bool(cfg.get("use_spacing", True))
    use_clf = bool(cfg.get("use_classifier_votes", True))
    use_perspective = bool(cfg.get("perspective", True))
    stud_ratio = float(cfg.get("stud_diam_to_pitch", STUD_DIAM_TO_PITCH))
    plate_delta = float(cfg.get("plate_proj_delta", 0.06))
    brick_delta = float(cfg.get("brick_proj_delta", 0.28))
    min_inliers = int(cfg.get("min_inliers", 4))
    max_rel_mad = float(cfg.get("max_rel_mad", 0.16))

    # Observations: (cx, cy, s_est, weight, source, det_idx)
    obs: list[tuple[float, float, float, float, str, int]] = []
    studs = stud_candidates or []
    by_parent: dict[int, list[dict[str, Any]]] = {}
    for st in studs:
        by_parent.setdefault(int(st["parent_idx"]), []).append(st)

    if use_studs and studs:
        for p_idx, p_studs in by_parent.items():
            # Cap per-brick stud diameter weight so one big plate doesn't dominate
            per_w = min(0.75, 2.2 / max(1, len(p_studs)))
            for st in p_studs:
                s_est = float(st["diameter"]) / stud_ratio
                if 6.0 <= s_est <= 260.0:
                    obs.append((st["cx"], st["cy"], s_est, per_w, "stud_diam", p_idx))

    if use_spacing and studs:
        for p_idx, p_studs in by_parent.items():
            if len(p_studs) < 2:
                continue
            coords = np.array([[st["cx"], st["cy"]] for st in p_studs], dtype=np.float64)
            diams = np.array([st["diameter"] for st in p_studs], dtype=np.float64)
            n_s = len(p_studs)
            pair_ests: list[tuple[float, float, float]] = []
            for i in range(n_s):
                dists = np.linalg.norm(coords - coords[i], axis=1)
                dists[i] = 1e9
                j = int(np.argmin(dists))
                d_ij = float(dists[j])
                d_ref = 0.5 * (diams[i] + diams[j])
                # Adjacent studs are 1.0 pitch apart (~1.61x stud diameter).
                # Filter out diagonal (~2.28x) or 2-pitch (~3.2x) gaps.
                if 1.15 * d_ref <= d_ij <= 2.05 * d_ref and 6.0 <= d_ij <= 260.0:
                    pair_ests.append((0.5 * (coords[i, 0] + coords[j, 0]), 0.5 * (coords[i, 1] + coords[j, 1]), d_ij))
            if pair_ests:
                per_w = min(1.4, 3.5 / len(pair_ests))
                for cx, cy, d_ij in pair_ests:
                    obs.append((cx, cy, d_ij, per_w, "stud_spacing", p_idx))

    if use_clf and preds:
        vote_min_prob = float(cfg.get("vote_min_prob", 0.35))
        for idx, (det, rect, pred) in enumerate(zip(detections, rects, preds)):
            ring = ring_infos[idx] if ring_infos is not None and idx < len(ring_infos) else {}
            if ring.get("ring_same_colour") or ring.get("inside_same_colour_parent"):
                continue
            if pred.part not in parts or pred.top_prob < vote_min_prob:
                continue
            if rect.get("long", 0.0) <= 1.0 or rect.get("short", 0.0) <= 1.0:
                continue
            if rect.get("rect_fill", 0.0) < 0.55:
                continue
            p = parts[pred.part]
            L = float(max(int(p["w"]), int(p["d"])))
            W = float(min(int(p["w"]), int(p["d"])))
            H = float(p["h"]) * PLATE_HEIGHT_STUDS
            is_thin = p.get("kind") in {"plate", "tile"} or int(p.get("h", 3)) <= 1
            delta = plate_delta if is_thin else brick_delta
            obs_asp = float(rect["long"]) / max(1e-3, float(rect["short"]))
            top_L, top_W = L + delta, W + delta
            top_asp = top_L / top_W
            top_err = abs(math.log(obs_asp / top_asp))
            best_s = 0.0
            w_vote = 0.0
            if top_err < 0.22:
                s_l = float(rect["long"]) / top_L
                s_w = float(rect["short"]) / top_W
                best_s = math.sqrt(s_l * s_w)
                w_vote = (0.6 + 1.2 * float(pred.top_prob)) * math.exp(-3.0 * top_err)
            else:
                # Check side-lying pose
                side_cands = [(max(L, H) + 0.14, min(L, H) + 0.14), (max(W, H) + 0.14, min(W, H) + 0.14)]
                best_side_err = 9.0
                for sl, sw in side_cands:
                    se = abs(math.log(obs_asp / (sl / sw)))
                    if se < best_side_err:
                        best_side_err = se
                        best_s = math.sqrt((float(rect["long"]) / sl) * (float(rect["short"]) / sw))
                if best_side_err < 0.20:
                    w_vote = 0.45 * float(pred.top_prob)
            if w_vote > 0.0 and 6.0 <= best_s <= 260.0:
                bx, by, bw, bh = det["bbox"]
                obs.append((bx + bw * 0.5, by + bh * 0.5, best_s, w_vote, "clf_vote", idx))

    if len(obs) < min_inliers:
        return PhotoScale(width=w, height=h, reliable=False, n_inliers=len(obs))

    vals = np.array([o[2] for o in obs], dtype=np.float64)
    wts = np.array([o[3] for o in obs], dtype=np.float64)
    mode_s = _log_kde_mode(vals, wts, sigma=0.11)
    inlier_mask = np.abs(np.log(vals / max(mode_s, 1e-6))) <= 0.26
    inliers = [o for o, ok in zip(obs, inlier_mask) if ok]
    distinct_dets = {o[5] for o in inliers}
    if len(inliers) < min_inliers or len(distinct_dets) < int(cfg.get("min_bricks", 3)):
        return PhotoScale(width=w, height=h, reliable=False, n_inliers=len(inliers))

    in_vals = np.array([o[2] for o in inliers], dtype=np.float64)
    in_wts = np.array([o[3] for o in inliers], dtype=np.float64)
    s0 = _weighted_median(in_vals, in_wts)
    rel_dev = np.abs(in_vals - s0) / max(s0, 1e-6)
    rel_mad = _weighted_median(rel_dev, in_wts)

    src_counts: dict[str, int] = {}
    for o in inliers:
        src_counts[o[4]] = src_counts.get(o[4], 0) + 1

    c0, ax, ay = s0, 0.0, 0.0
    persp_used = False
    if use_perspective and len(inliers) >= 8 and len(distinct_dets) >= 5:
        nx = np.array([o[0] / max(1.0, float(w)) - 0.5 for o in inliers], dtype=np.float64)
        ny = np.array([o[1] / max(1.0, float(h)) - 0.5 for o in inliers], dtype=np.float64)
        if (nx.max() - nx.min()) >= 0.20 or (ny.max() - ny.min()) >= 0.20:
            pc0, pax, pay = _fit_huber_plane(nx, ny, in_vals, in_wts, s0)
            pred_s = pc0 + pax * nx + pay * ny
            plane_mad = _weighted_median(np.abs(in_vals - pred_s) / np.maximum(pred_s, 1e-6), in_wts)
            if plane_mad < rel_mad * 0.94 and pc0 > 6.0:
                c0, ax, ay = pc0, pax, pay
                rel_mad = plane_mad
                persp_used = True

    reliable = bool(rel_mad <= max_rel_mad and 6.0 <= c0 <= 250.0)
    return PhotoScale(
        s0=float(c0),
        ax=float(ax),
        ay=float(ay),
        width=w,
        height=h,
        reliable=reliable,
        perspective_used=persp_used,
        rel_mad=float(rel_mad),
        n_inliers=len(inliers),
        n_sources=src_counts,
    )


def _mask_bounds(mask: np.ndarray, bbox: list[int] | tuple[int, int, int, int] | None = None) -> tuple[int, int, int, int, int] | None:
    h, w = mask.shape[:2]
    if bbox is not None and len(bbox) == 4:
        bx, by, bw, bh = int(bbox[0]), int(bbox[1]), int(bbox[2]), int(bbox[3])
        if bw > 0 and bh > 0:
            x0, y0 = max(0, bx), max(0, by)
            x1, y1 = min(w, bx + bw), min(h, by + bh)
            if x1 > x0 and y1 > y0:
                sub = mask[y0:y1, x0:x1]
                area = int(sub.sum())
                if area > 0:
                    return x0, y0, x1, y1, area
    ys, xs = np.nonzero(mask)
    if not len(xs):
        return None
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1, len(xs)


def _rotated_brick_crop(
    image_rgb: np.ndarray,
    mask: np.ndarray,
    bbox: list[int] | tuple[int, int, int, int] | None = None,
) -> tuple[np.ndarray, np.ndarray, tuple[float, float], tuple[float, float], float] | None:
    """Rotate the local brick crop so the minAreaRect long axis is horizontal."""
    bounds = _mask_bounds(mask, bbox)
    if bounds is None or bounds[4] < 16:
        return None
    x0, y0, x1, y1, _ = bounds
    sub_mask = mask[y0:y1, x0:x1].astype(np.uint8)
    cnts, _ = cv2.findContours(sub_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not cnts:
        return None
    cnt = max(cnts, key=cv2.contourArea)
    (rcx, rcy), (rw, rh), angle = cv2.minAreaRect(cnt)
    if rw < 1.0 or rh < 1.0:
        return None
    # Ensure width >= height after rotation
    if rw < rh:
        rw, rh = rh, rw
        angle += 90.0
    pad = 4
    H, W = image_rgb.shape[:2]
    py0, py1 = max(0, y0 - pad), min(H, y1 + pad)
    px0, px1 = max(0, x0 - pad), min(W, x1 + pad)
    crop_img = image_rgb[py0:py1, px0:px1]
    crop_m = mask[py0:py1, px0:px1].astype(np.uint8) * 255
    lcx = rcx + (x0 - px0)
    lcy = rcy + (y0 - py0)
    out_w = max(8, int(math.ceil(rw)) + 6)
    out_h = max(8, int(math.ceil(rh)) + 6)
    M = cv2.getRotationMatrix2D((lcx, lcy), angle, 1.0)
    M[0, 2] += out_w * 0.5 - lcx
    M[1, 2] += out_h * 0.5 - lcy
    rot_img = cv2.warpAffine(crop_img, M, (out_w, out_h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    rot_m = cv2.warpAffine(crop_m, M, (out_w, out_h), flags=cv2.INTER_NEAREST) > 127
    return rot_img, rot_m, (float(rcx + x0), float(rcy + y0)), (float(rw), float(rh)), float(angle)


def _measure_side_wall_and_studs(
    rot_img: np.ndarray,
    rot_m: np.ndarray,
    local_scale: float,
) -> tuple[float, float, int]:
    """Measure visible side-wall strip width (in studs), contrast, and image-level stud peaks."""
    if local_scale < 8.0 or rot_m.sum() < 25:
        return 0.0, 0.0, 0
    gray = cv2.cvtColor(rot_img, cv2.COLOR_RGB2GRAY).astype(np.float32)
    H, W = rot_m.shape
    ys, xs = np.nonzero(rot_m)
    if not len(xs):
        return 0.0, 0.0, 0
    my0, my1 = int(ys.min()), int(ys.max()) + 1
    mx0, mx1 = int(xs.min()), int(xs.max()) + 1
    mh, mw = my1 - my0, mx1 - mx0

    # 1. Side-wall detection along short axis (y) and long axis (x):
    # A brick viewed off-axis has a darker or brighter band parallel to one edge
    # of width ~0.25..0.95 studs separated by a sharp intensity step from the top face.
    best_wall_studs = 0.0
    best_contrast = 0.0
    if mh >= max(8, int(0.9 * local_scale)) and mw >= max(8, int(0.9 * local_scale)):
        # Row-wise median luminance inside the middle 70% of width
        c0 = mx0 + int(0.15 * mw)
        c1 = max(c0 + 2, mx1 - int(0.15 * mw))
        row_meds = np.full(mh, np.nan, dtype=np.float32)
        for r in range(mh):
            m_row = rot_m[my0 + r, c0:c1]
            if m_row.sum() >= 3:
                row_meds[r] = float(np.median(gray[my0 + r, c0:c1][m_row]))
        valid = ~np.isnan(row_meds)
        if valid.sum() >= 8:
            idx_valid = np.nonzero(valid)[0]
            prof = np.interp(np.arange(mh), idx_valid, row_meds[valid])
            grad = np.abs(np.diff(prof))
            # Search for sharpest step within [0.15s, min(0.95s, 0.45*mh)] from top or bottom edge
            lo_px = max(2, int(0.15 * local_scale))
            hi_px = min(int(0.95 * local_scale), int(0.45 * mh))
            if hi_px > lo_px:
                for from_top in (True, False):
                    if from_top:
                        sl = grad[lo_px:hi_px]
                        if not len(sl):
                            continue
                        k = lo_px + int(np.argmax(sl))
                        band = prof[1 : k + 1]
                        body = prof[k + 2 : min(mh - 1, k + 2 + int(max(4, local_scale)))]
                        width_px = float(k + 1)
                    else:
                        sl = grad[mh - 1 - hi_px : mh - 1 - lo_px]
                        if not len(sl):
                            continue
                        k_rel = int(np.argmax(sl))
                        k = (mh - 1 - hi_px) + k_rel
                        band = prof[k + 1 : mh - 1]
                        body = prof[max(1, k - int(max(4, local_scale))) : k]
                        width_px = float(mh - 1 - k)
                    if len(band) >= 2 and len(body) >= 3:
                        contrast = abs(float(np.median(body)) - float(np.median(band)))
                        # Require the side band to be fairly uniform relative to the step
                        band_mad = float(np.median(np.abs(band - np.median(band))))
                        if contrast > 14.0 and contrast > 2.2 * (band_mad + 2.0) and contrast > best_contrast:
                            best_contrast = contrast
                            best_wall_studs = width_px / local_scale

    # 2. Image-level circular stud / tube blob count via DoG at stud radius
    img_studs = 0
    sigma1 = max(1.0, 0.14 * local_scale)
    sigma2 = max(1.8, 0.30 * local_scale)
    b1 = cv2.GaussianBlur(gray, (0, 0), sigma1)
    b2 = cv2.GaussianBlur(gray, (0, 0), sigma2)
    dog = np.abs(b1 - b2)
    erode_r = max(1, int(0.14 * local_scale))
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * erode_r + 1, 2 * erode_r + 1))
    inner = cv2.erode(rot_m.astype(np.uint8), kernel) > 0
    if inner.sum() >= 16:
        dog_in = dog * inner
        nms_r = max(2, int(0.38 * local_scale))
        dil = cv2.dilate(dog_in, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * nms_r + 1, 2 * nms_r + 1)))
        vals = dog_in[inner]
        thr = max(7.0, float(np.percentile(vals, 80)) * 0.9)
        peaks = (dog_in >= dil - 1e-5) & (dog_in >= thr) & inner
        img_studs = int(peaks.sum())

    return float(best_wall_studs), float(best_contrast), img_studs


def measure_detection(
    image_rgb: np.ndarray,
    mask: np.ndarray,
    rect: dict[str, float],
    photo_scale: PhotoScale,
    det_studs: list[dict[str, Any]] | None = None,
    bbox: list[int] | tuple[int, int, int, int] | None = None,
) -> BrickMeasurement:
    """Measure one brick detection in stud units using local photo scale."""
    bounds = _mask_bounds(mask, bbox)
    if bounds is None:
        return BrickMeasurement()
    x0, y0, x1, y1, area_int = bounds
    sub_ys, sub_xs = np.nonzero(mask[y0:y1, x0:x1])
    if not len(sub_xs):
        return BrickMeasurement()
    cx = float(sub_xs.mean() + x0)
    cy = float(sub_ys.mean() + y0)
    s = photo_scale.at(cx, cy) if photo_scale.reliable else 0.0
    long_px = float(rect.get("long", 0.0))
    short_px = float(rect.get("short", 0.0))
    area_px = float(area_int)
    meas = BrickMeasurement(
        local_scale=s,
        long_px=long_px,
        short_px=short_px,
        aspect=float(rect.get("aspect", 1.0)),
        rect_fill=float(rect.get("rect_fill", 0.0)),
        circularity=float(rect.get("circularity", 0.0)),
        cx=cx,
        cy=cy,
    )
    if s <= 1e-6:
        return meas
    meas.long_studs = long_px / s
    meas.short_studs = short_px / s
    meas.area_studs = area_px / (s * s)

    rot = _rotated_brick_crop(image_rgb, mask, bbox=(x0, y0, x1 - x0, y1 - y0))
    if rot is not None:
        rot_img, rot_m, (rcx, rcy), (rw, rh), angle = rot
        meas.cx, meas.cy, meas.angle = rcx, rcy, angle
        wall_s, wall_c, img_studs = _measure_side_wall_and_studs(rot_img, rot_m, s)
        meas.side_wall_studs = wall_s
        meas.side_wall_contrast = wall_c
        meas.img_stud_count = img_studs
        meas.top_long_studs = meas.long_studs
        meas.top_short_studs = max(0.3, meas.short_studs - (wall_s if wall_c > 18.0 else 0.0))
    else:
        meas.top_long_studs = meas.long_studs
        meas.top_short_studs = meas.short_studs

    if det_studs:
        # Keep only studs consistent with local_scale
        valid_s = [st for st in det_studs if 0.32 * s <= st["diameter"] <= 0.92 * s]
        meas.sam_stud_count = len(valid_s)
        if len(valid_s) >= 2:
            rad = math.radians(-meas.angle)
            ca, sa = math.cos(rad), math.sin(rad)
            us = [(st["cx"] - meas.cx) * ca - (st["cy"] - meas.cy) * sa for st in valid_s]
            vs = [(st["cx"] - meas.cx) * sa + (st["cy"] - meas.cy) * ca for st in valid_s]
            # Center-to-center span + 1 stud pitch gives lower bound on stud count along each axis
            meas.sam_span_long = (max(us) - min(us)) / s + 1.0
            meas.sam_span_short = (max(vs) - min(vs)) / s + 1.0
    return meas


def part_area_factor(part: dict[str, Any]) -> tuple[float, float]:
    """Return (top_area_factor, side_area_factor) accounting for round, cone, slope, and L-shapes."""
    kind = str(part.get("kind", ""))
    L = float(max(int(part["w"]), int(part["d"])))
    W = float(min(int(part["w"]), int(part["d"])))
    cells = part.get("cells")
    if kind in {"round", "cone"}:
        top_f = math.pi * 0.25
        side_f = 0.68 if kind == "cone" else 0.92
        return top_f, side_f
    top_f = float(len(cells)) / max(1.0, L * W) if cells else 1.0
    top_f = min(1.0, max(0.5, top_f))
    if kind in {"slope", "slope-inverted", "curved"}:
        return top_f, 0.72
    return top_f, 1.0


def min_projection_dims(part: dict[str, Any]) -> tuple[float, float]:
    """Minimum plausible physical (area_studs, long_studs) across top and side views."""
    L = float(max(int(part["w"]), int(part["d"])))
    W = float(min(int(part["w"]), int(part["d"])))
    H = float(part.get("h", 1)) * PLATE_HEIGHT_STUDS
    top_f, side_f = part_area_factor(part)
    top_area = L * W * top_f
    side_areas = [L * H * side_f, W * H * side_f]
    min_area = min([top_area, *side_areas])
    min_long = min(L, max(W, H))
    return float(min_area), float(min_long)


def score_candidate_measurement(
    part: dict[str, Any],
    meas: BrickMeasurement,
    config: dict[str, Any] | None = None,
) -> tuple[float, str, float, float, bool]:
    """Physical log-likelihood score for a candidate part given a BrickMeasurement.

    Returns (log_like, best_pose, long_err_studs, short_err_studs, agrees).
    """
    if meas.local_scale <= 1e-6 or meas.long_studs <= 0.0:
        return 0.0, "unknown", 0.0, 0.0, True
    cfg = config or {}
    plate_delta = float(cfg.get("plate_proj_delta", 0.06))
    brick_delta = float(cfg.get("brick_proj_delta", 0.28))
    side_delta = float(cfg.get("side_proj_delta", 0.16))
    sigma_long = float(cfg.get("sigma_long", 0.38))
    sigma_short = float(cfg.get("sigma_short", 0.30))
    sigma_rel = float(cfg.get("sigma_rel", 0.11))
    sigma_area = float(cfg.get("sigma_area", 0.24))
    agree_max_err = float(cfg.get("agree_max_stud_err", 0.72))

    L = float(max(int(part["w"]), int(part["d"])))
    W = float(min(int(part["w"]), int(part["d"])))
    kind = str(part.get("kind", ""))
    H = float(part.get("h", 1)) * PLATE_HEIGHT_STUDS
    is_thin = kind in {"plate", "tile"} or int(part.get("h", 3)) <= 1
    delta = plate_delta if is_thin else brick_delta
    top_f, side_f = part_area_factor(part)

    # Candidate poses: (exp_long, exp_short, exp_area, pose_name, pose_prior_log)
    poses: list[tuple[float, float, float, str, float]] = [
        (L + delta, W + delta, (L + 0.7 * delta) * (W + 0.7 * delta) * top_f, "top", 0.0)
    ]
    # Side-lying poses: brick (h=1.2) or plate (h=0.4) standing on its side
    for horiz in ({L, W} if W != L else {L}):
        sl, sw = max(horiz, H), min(horiz, H)
        poses.append((sl + side_delta, sw + side_delta, (sl + 0.5 * side_delta) * (sw + 0.5 * side_delta) * side_f, "side", -0.35))

    best_ll = -1e9
    best_pose = "top"
    best_lerr = 9.0
    best_serr = 9.0
    for exp_l, exp_w, exp_a, pose, prior in poses:
        # Scale uncertainty grows mildly with length (perspective/calibration residual)
        sl_eff = math.hypot(sigma_long, sigma_rel * exp_l)
        sw_eff = math.hypot(sigma_short, sigma_rel * exp_w)
        l_err = abs(meas.long_studs - exp_l)
        w_err = abs(meas.short_studs - exp_w)
        a_err = abs(math.log(max(meas.area_studs, 0.05) / max(exp_a, 0.05)))
        ll = prior - 0.5 * (l_err / sl_eff) ** 2 - 0.5 * (w_err / sw_eff) ** 2 - 0.35 * (a_err / sigma_area) ** 2

        # Stud count consistency (only penalize impossible over-counts: e.g. 5 SAM studs on a 1x4!)
        max_studs = L * W
        if pose == "top" and meas.sam_stud_count > 0:
            if meas.sam_stud_count > max_studs + 0.5:
                ll -= 1.8 * (meas.sam_stud_count - max_studs)
            if meas.sam_span_long > L + 0.65:
                ll -= 1.5 * (meas.sam_span_long - L)
            if meas.sam_span_short > W + 0.65:
                ll -= 1.5 * (meas.sam_span_short - W)
        elif pose == "side" and meas.sam_stud_count >= 3:
            # Many interior circular studs strongly favor top-up pose over side-lying
            ll -= 0.8 * (meas.sam_stud_count - 2)

        # Side-wall height clue for top-pose brick vs plate
        if pose == "top" and meas.side_wall_contrast > 20.0 and meas.side_wall_studs > 0.0:
            if kind == "plate" and meas.side_wall_studs > 0.42:
                ll -= 0.75 * min(2.0, (meas.side_wall_studs - 0.42) / 0.25)
            elif kind == "brick" and meas.side_wall_studs > 0.38:
                ll += 0.25

        if ll > best_ll:
            best_ll = ll
            best_pose = pose
            best_lerr = l_err
            best_serr = w_err

    agrees = bool(
        best_lerr <= max(agree_max_err, 0.22 * max(L, 1.0))
        and best_serr <= max(0.58, 0.22 * max(W, 1.0))
        and best_ll >= float(cfg.get("agree_min_ll", -3.2))
    )
    return float(best_ll), best_pose, float(best_lerr), float(best_serr), agrees


def is_top_down_brick_plate_ambiguous(
    meas: BrickMeasurement,
    part: dict[str, Any],
    best_pose: str,
    brick_prob: float,
    plate_prob: float,
    config: dict[str, Any] | None = None,
) -> bool:
    """Detect genuine top-down brick/plate ambiguity where no side wall is visible."""
    if best_pose != "top" or meas.local_scale <= 1e-6:
        return False
    cfg = config or {}
    # Only ambiguous if the visual classifier itself sees some plausibility in the other kind
    if min(brick_prob, plate_prob) < float(cfg.get("ambig_min_alt_prob", 0.08)):
        return False
    # If there is a strong thick side wall, brick vs plate IS visually distinguishable
    if meas.side_wall_contrast > 22.0 and meas.side_wall_studs > 0.38:
        return False
    L = float(max(int(part["w"]), int(part["d"])))
    W = float(min(int(part["w"]), int(part["d"])))
    excess_l = meas.long_studs - L
    excess_w = meas.short_studs - W
    # Near-zero excess means straight top-down view: both brick and plate project to ~LxW
    return bool(abs(excess_l) <= 0.22 and abs(excess_w) <= 0.22 and max(brick_prob, plate_prob) < float(cfg.get("ambig_confident_prob", 0.88)))


def measurement_feature_vector(meas: BrickMeasurement | None, include_sam_studs: bool = True) -> np.ndarray:
    """Fixed-length 12-D physical measurement vector for Option B (MLP head with scale features).

    When `meas` is None or `meas.local_scale <= 0` (e.g. single-brick photo with no scene scale),
    returns zeros with `has_scale = 0.0` so a head trained with scale-dropout degrades gracefully.
    """
    if meas is None or meas.local_scale <= 1e-6 or meas.long_studs <= 0.0:
        return np.zeros(12, dtype=np.float32)
    ls = float(np.clip(meas.long_studs, 0.2, 20.0))
    ss = float(np.clip(meas.short_studs, 0.2, 20.0))
    ar = float(np.clip(meas.area_studs, 0.05, 200.0))
    return np.array(
        [
            1.0,
            math.log(ls),
            math.log(ss),
            math.log(ar),
            min(ls, 12.0) / 8.0,
            min(ss, 8.0) / 6.0,
            float(meas.rect_fill),
            float(np.clip(meas.side_wall_studs, 0.0, 2.5)),
            float(np.clip(meas.side_wall_contrast / 100.0, 0.0, 1.5)),
            float(min(meas.sam_stud_count, 24) / 16.0) if include_sam_studs else 0.0,
            float(min(meas.img_stud_count, 24) / 16.0),
            float(ls - round(ls)),
        ],
        dtype=np.float32,
    )
