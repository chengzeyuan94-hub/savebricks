"""Contour cleaning for brick segmentation: shadow removal, background rejection, and fragment merging.

Every stage is controlled by explicit switches so each improvement can be ablated
independently on train-derived validation scenes.
"""

from __future__ import annotations

import math
from typing import Any

import cv2
import numpy as np


def _rgb_to_lab_float(rgb: np.ndarray) -> np.ndarray:
    """OpenCV LAB converted to standard ranges: L in [0, 100], a/b in [-128, 127]."""
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    lab[:, :, 0] *= 100.0 / 255.0
    lab[:, :, 1] -= 128.0
    lab[:, :, 2] -= 128.0
    return lab


def _local_bg_lab(
    lab: np.ndarray,
    mask: np.ndarray,
    all_bricks: np.ndarray,
    scale: float,
) -> tuple[np.ndarray, float, float]:
    """Estimate local background LAB around `mask`, excluding other brick masks and cast shadows.

    Returns (bg_lab_median, local_bg_delta_lab, boundary_grad).
    """
    ys, xs = np.nonzero(mask)
    if not len(xs):
        return np.array([50.0, 0.0, 0.0], dtype=np.float32), 0.0, 0.0
    h, w = mask.shape
    pad = max(12, int(round(18 * scale)))
    y0, y1 = max(0, int(ys.min()) - pad), min(h, int(ys.max()) + 1 + pad)
    x0, x1 = max(0, int(xs.min()) - pad), min(w, int(xs.max()) + 1 + pad)
    sub_m = mask[y0:y1, x0:x1].astype(np.uint8)
    sub_all = all_bricks[y0:y1, x0:x1]
    sub_lab = lab[y0:y1, x0:x1]

    r_in = max(2, int(round(3 * scale)))
    r_out = max(7, int(round(12 * scale)))
    k_in = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r_in + 1, 2 * r_in + 1))
    k_out = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r_out + 1, 2 * r_out + 1))
    ring = (cv2.dilate(sub_m, k_out) > 0) & ~(cv2.dilate(sub_m, k_in) > 0)
    ring_bg = ring & ~sub_all
    ring_px = sub_lab[ring_bg] if ring_bg.sum() >= 25 else sub_lab[ring]
    if len(ring_px) < 10:
        return np.array([50.0, 0.0, 0.0], dtype=np.float32), 99.0, 99.0

    # Use upper 65% luminance of background ring to ignore cast shadows next to the brick
    l_thr = float(np.percentile(ring_px[:, 0], 35))
    lit_bg = ring_px[ring_px[:, 0] >= l_thr]
    if len(lit_bg) < 8:
        lit_bg = ring_px
    bg_med = np.median(lit_bg, axis=0).astype(np.float32)

    in_px = sub_lab[sub_m > 0]
    in_med = np.median(in_px, axis=0).astype(np.float32)
    delta_lab = float(np.linalg.norm(in_med - bg_med))

    # Boundary gradient strength right on the contour
    edge_k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    border = (cv2.dilate(sub_m, edge_k) > 0) ^ (cv2.erode(sub_m, edge_k) > 0)
    l_chan = sub_lab[:, :, 0]
    gx = cv2.Sobel(l_chan, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(l_chan, cv2.CV_32F, 0, 1, ksize=3)
    gmag = np.hypot(gx, gy)
    b_grad = float(np.median(gmag[border])) if border.any() else 0.0
    return bg_med, delta_lab, b_grad


def trim_attached_shadows(
    image_rgb: np.ndarray,
    detections: list[dict[str, Any]],
    scale: float = 1.0,
    config: dict[str, Any] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Remove attached cast shadows from brick contours and drop standalone shadow detections.

    Preserves black/dark bricks by requiring strong luminance contrast against the brick's
    own lit interior (for trimming) or flat, highlight-free, background-hued darkness adjacent
    to a brighter brick (for standalone rejection).
    """
    if not detections:
        return detections, {"trimmed": 0, "dropped_shadow": 0}
    cfg = config or {}
    h, w = image_rgb.shape[:2]
    lab = _rgb_to_lab_float(image_rgb)
    gray = cv2.cvtColor(image_rgb, cv2.COLOR_RGB2GRAY).astype(np.float32)
    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    grad_mag = np.hypot(gx, gy)

    all_bricks = np.zeros((h, w), dtype=bool)
    for det in detections:
        m = det.get("mask")
        if m is not None:
            all_bricks |= m

    # Pass 1: trim dark peripheral shadow pixels from lit bricks
    trimmed_n = 0
    brick_lums: list[float] = []
    local_bgs: list[tuple[np.ndarray, float, float]] = []
    for det in detections:
        mask = det.get("mask")
        if mask is None or not np.any(mask):
            brick_lums.append(0.0)
            local_bgs.append((np.zeros(3, dtype=np.float32), 0.0, 0.0))
            continue
        bg_med, delta_lab, b_grad = _local_bg_lab(lab, mask, all_bricks, scale)
        local_bgs.append((bg_med, delta_lab, b_grad))

        ys, xs = np.nonzero(mask)
        y0, y1 = int(ys.min()), int(ys.max()) + 1
        x0, x1 = int(xs.min()), int(xs.max()) + 1
        sub_m = mask[y0:y1, x0:x1]
        sub_lab = lab[y0:y1, x0:x1]
        in_lab = sub_lab[sub_m]
        l_vals = in_lab[:, 0]
        # Brick lit body: upper 45% luminance
        l_p55 = float(np.percentile(l_vals, 55))
        l_p80 = float(np.percentile(l_vals, 80))
        brick_lums.append(float(np.median(l_vals)))

        # Only attempt attached-shadow trimming if brick itself is lit (protects black bricks!)
        if l_p80 < float(cfg.get("min_lit_brick_L", 40.0)) or l_p55 < 34.0:
            continue
        lit_mask_px = in_lab[l_vals >= l_p55]
        lit_ab = np.median(lit_mask_px[:, 1:3], axis=0)

        # Candidate shadow pixels: much darker than both lit brick body and local background,
        # and closer in chromaticity to background (or near-black deep shadow on bright brick).
        l_cut = min(float(cfg.get("shadow_L_max", 38.0)), 0.52 * l_p80, 0.68 * float(bg_med[0]))
        cand = sub_m & (sub_lab[:, :, 0] < l_cut)
        if cand.sum() < max(15, int(0.03 * sub_m.sum())):
            continue
        ab_to_bg = np.linalg.norm(sub_lab[:, :, 1:3] - bg_med[1:3], axis=2)
        ab_to_brick = np.linalg.norm(sub_lab[:, :, 1:3] - lit_ab, axis=2)
        hue_ok = (ab_to_bg <= ab_to_brick + 6.0) | ((sub_lab[:, :, 0] < 16.0) & (l_p80 > 54.0))
        cand = cand & hue_ok
        if not np.any(cand):
            continue

        # Restrict removal strictly to shadow components touching the outer mask boundary
        edge_k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
        outer_ring = sub_m & ~(cv2.erode(sub_m.astype(np.uint8), edge_k, borderType=cv2.BORDER_CONSTANT, borderValue=0) > 0)
        n_cc, cc = cv2.connectedComponents(cand.astype(np.uint8), connectivity=4)
        remove = np.zeros_like(sub_m)
        for cid in range(1, n_cc):
            comp = cc == cid
            if np.any(comp & outer_ring):
                remove |= comp
        if not np.any(remove):
            continue
        cleaned = sub_m & ~remove
        # Keep largest connected component of cleaned brick
        n_cc2, cc2 = cv2.connectedComponents(cleaned.astype(np.uint8), connectivity=4)
        if n_cc2 <= 1:
            continue
        sizes = np.bincount(cc2.ravel())[1:]
        best_cid = 1 + int(np.argmax(sizes))
        cleaned = cc2 == best_cid
        rem_frac = float(cleaned.sum()) / max(1.0, float(sub_m.sum()))
        if rem_frac < 0.45 or rem_frac > 0.98:
            continue
        # Verify remaining shape is still solid/clean
        cnts, _ = cv2.findContours(cleaned.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not cnts:
            continue
        cnt = max(cnts, key=cv2.contourArea)
        hull = cv2.convexHull(cnt)
        sol = float(cleaned.sum()) / max(1.0, float(cv2.contourArea(hull)))
        if sol < 0.48:
            continue
        new_full = np.zeros_like(mask)
        new_full[y0:y1, x0:x1] = cleaned
        det["mask"] = new_full
        det["area"] = int(cleaned.sum())
        _refresh_poly_bbox(det)
        brick_lums[-1] = float(np.median(sub_lab[:, :, 0][cleaned]))
        trimmed_n += 1

    # Pass 2: drop standalone cast-shadow masks (flat dark bg-hued strip hugging a brighter brick)
    if not bool(cfg.get("drop_standalone_shadows", True)):
        return detections, {"trimmed": trimmed_n, "dropped_shadow": 0}

    kept: list[dict[str, Any]] = []
    dropped_n = 0
    # Build label map of bright bricks (L_med >= 35)
    bright_map = np.zeros((h, w), dtype=bool)
    for det, lmed in zip(detections, brick_lums):
        if lmed >= 36.0 and det.get("mask") is not None:
            bright_map |= det["mask"]
    adj_r = max(3, int(round(5 * scale)))
    adj_k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * adj_r + 1, 2 * adj_r + 1))
    bright_dil = cv2.dilate(bright_map.astype(np.uint8), adj_k) > 0

    for det, lmed, (bg_med, _dl, _bg) in zip(detections, brick_lums, local_bgs):
        mask = det.get("mask")
        if mask is None or not np.any(mask):
            continue
        px_lab = lab[mask]
        l_p90 = float(np.percentile(px_lab[:, 0], 90))
        l_std = float(np.std(px_lab[:, 0]))
        ab_dist = float(np.linalg.norm(np.median(px_lab[:, 1:3], axis=0) - bg_med[1:3]))
        mean_g = float(np.mean(grad_mag[mask]))
        is_dark_flat = (
            lmed < float(cfg.get("standalone_L_med_max", 26.0))
            and l_p90 < float(cfg.get("standalone_L_p90_max", 40.0))
            and lmed < 0.58 * float(bg_med[0])
            and l_std < 9.0
            and mean_g < float(cfg.get("standalone_grad_max", 12.0))
        )
        chroma_match = ab_dist < 11.0 or float(np.linalg.norm(np.median(px_lab[:, 1:3], axis=0))) < 10.0
        touches_bright = bool(np.any(mask & bright_dil))
        if is_dark_flat and chroma_match and touches_bright:
            dropped_n += 1
            continue
        kept.append(det)

    return kept, {"trimmed": trimmed_n, "dropped_shadow": dropped_n}


def filter_background_clutter(
    image_rgb: np.ndarray,
    detections: list[dict[str, Any]],
    scale: float = 1.0,
    config: dict[str, Any] | None = None,
) -> tuple[list[dict[str, Any]], int]:
    """Drop flat wood-grain / glare / background-texture patches with weak local boundary contrast."""
    if not detections:
        return detections, 0
    cfg = config or {}
    h, w = image_rgb.shape[:2]
    lab = _rgb_to_lab_float(image_rgb)
    all_bricks = np.zeros((h, w), dtype=bool)
    for det in detections:
        if det.get("mask") is not None:
            all_bricks |= det["mask"]

    min_delta = float(cfg.get("bg_min_delta_lab", 8.5))
    min_grad = float(cfg.get("bg_min_boundary_grad", 9.0))
    kept: list[dict[str, Any]] = []
    dropped = 0
    for det in detections:
        mask = det.get("mask")
        if mask is None or not np.any(mask):
            continue
        _, delta_lab, b_grad = _local_bg_lab(lab, mask, all_bricks, scale)
        # Reject only when BOTH interior colour matches local background AND boundary edge is weak
        if delta_lab < min_delta and b_grad < min_grad:
            dropped += 1
            continue
        kept.append(det)
    return kept, dropped


def merge_same_brick_fragments(
    image_rgb: np.ndarray,
    detections: list[dict[str, Any]],
    scale: float = 1.0,
    config: dict[str, Any] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Merge fragments belonging to the same brick (top face + side face + contained studs).

    Conservative by design so adjacent separate bricks in crowded heaps are not merged:
    requires matching chromaticity (hue/ab, invariant to top-vs-side shading), shared boundary,
    thin-strip / subsidiary-fragment geometry, and high combined solidity/rectangularity.
    """
    if len(detections) <= 1:
        return detections, {"absorbed": 0, "merged_faces": 0}
    cfg = config or {}
    lab = _rgb_to_lab_float(image_rgb)
    h, w = image_rgb.shape[:2]

    # Sort largest first
    work = sorted(detections, key=lambda d: int(d.get("area", 0)), reverse=True)
    absorbed_n = 0
    merged_n = 0

    def _stats(mask: np.ndarray, bbox_hint: tuple[int, int, int, int] | None = None) -> dict[str, Any]:
        if bbox_hint is not None:
            bx, by, bw, bh = bbox_hint
            x0, y0 = max(0, int(bx)), max(0, int(by))
            x1, y1 = min(w, int(bx + bw)), min(h, int(by + bh))
            sub_b = mask[y0:y1, x0:x1]
            if not np.any(sub_b):
                ys, xs = np.nonzero(mask)
                y0, y1 = int(ys.min()), int(ys.max()) + 1
                x0, x1 = int(xs.min()), int(xs.max()) + 1
                sub_b = mask[y0:y1, x0:x1]
        else:
            ys, xs = np.nonzero(mask)
            y0, y1 = int(ys.min()), int(ys.max()) + 1
            x0, x1 = int(xs.min()), int(xs.max()) + 1
            sub_b = mask[y0:y1, x0:x1]
        px = lab[y0:y1, x0:x1][sub_b]
        area_int = int(sub_b.sum())
        sub = sub_b.astype(np.uint8)
        cnts, _ = cv2.findContours(sub, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        cnt = max(cnts, key=cv2.contourArea) if cnts else None
        if cnt is not None and len(cnt) >= 5:
            _, (rw, rh), ang = cv2.minAreaRect(cnt)
            if rw < rh:
                rw, rh = rh, rw
                ang += 90.0
            hull_a = max(1.0, float(cv2.contourArea(cv2.convexHull(cnt))))
            sol = float(area_int) / hull_a
        else:
            rw, rh, ang, sol = float(x1 - x0), float(y1 - y0), 0.0, 1.0
        return {
            "area": area_int,
            "bbox": (x0, y0, x1, y1),
            "ab": np.median(px[:, 1:3], axis=0).astype(np.float32),
            "L": float(np.median(px[:, 0])),
            "long": float(max(rw, rh)),
            "short": float(max(min(rw, rh), 1.0)),
            "angle": float(ang % 180.0),
            "solidity": float(sol),
        }

    stats = [_stats(d["mask"], tuple(d["bbox"]) if d.get("bbox") else None) for d in work]
    alive = [True] * len(work)
    dil_r = max(2, int(round(3 * scale)))
    dil_k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * dil_r + 1, 2 * dil_r + 1))
    max_ab = float(cfg.get("merge_max_ab_dist", 15.0))
    min_comb_sol = float(cfg.get("merge_min_combined_solidity", 0.80))
    min_comb_rect = float(cfg.get("merge_min_combined_rect_fill", 0.60))

    for i in range(len(work)):
        if not alive[i]:
            continue
        for j in range(i + 1, len(work)):
            if not alive[j]:
                continue
            si, sj = stats[i], stats[j]
            # Fast bbox proximity check
            ax0, ay0, ax1, ay1 = si["bbox"]
            bx0, by0, bx1, by1 = sj["bbox"]
            pad = dil_r + 2
            if bx1 + pad < ax0 or bx0 - pad > ax1 or by1 + pad < ay0 or by0 - pad > ay1:
                continue
            ab_dist = float(np.linalg.norm(si["ab"] - sj["ab"]))
            # Chromaticity must match (or both low-chroma neutral white/grey/black with close L)
            neutral_ok = (
                float(np.linalg.norm(si["ab"])) < 8.0
                and float(np.linalg.norm(sj["ab"])) < 8.0
                and abs(si["L"] - sj["L"]) < 28.0
            )
            if ab_dist > max_ab and not neutral_ok:
                continue
            # Compute crop union region
            ux0, uy0 = max(0, min(ax0, bx0) - pad), max(0, min(ay0, by0) - pad)
            ux1, uy1 = min(w, max(ax1, bx1) + pad), min(h, max(ay1, by1) + pad)
            mi = work[i]["mask"][uy0:uy1, ux0:ux1]
            mj = work[j]["mask"][uy0:uy1, ux0:ux1]
            inter = int(np.logical_and(mi, mj).sum())
            contain = inter / max(1, sj["area"])

            # Case 1: smaller fragment mostly inside larger brick (stud/tube/highlight fragment)
            if contain >= 0.45 and sj["area"] <= 0.45 * si["area"]:
                comb_sub = mi | mj
                work[i]["mask"][uy0:uy1, ux0:ux1] = comb_sub
                alive[j] = False
                stats[i] = _stats(work[i]["mask"], (ux0, uy0, ux1 - ux0, uy1 - uy0))
                absorbed_n += 1
                continue

            # Case 2: adjacent side face / split strip of the same brick
            if sj["area"] > 0.60 * si["area"]:
                continue
            # Check shared contact length
            mj_dil = cv2.dilate(mj.astype(np.uint8), dil_k) > 0
            contact = int(np.logical_and(mi, mj_dil).sum())
            # Approximate seam length in pixels
            seam_len = contact / max(1.0, float(dil_r))
            if seam_len < 0.45 * sj["long"]:
                continue
            # Orientation alignment (side face is parallel to one edge of top face, 0 or 90 deg)
            da = abs(si["angle"] - sj["angle"]) % 180.0
            da = min(da, 180.0 - da)
            if da > 22.0 and abs(da - 90.0) > 22.0:
                continue
            comb_sub = mi | mj
            cnts, _ = cv2.findContours(comb_sub.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            if not cnts:
                continue
            cnt = max(cnts, key=cv2.contourArea)
            hull_a = max(1.0, float(cv2.contourArea(cv2.convexHull(cnt))))
            comb_area = float(comb_sub.sum())
            comb_sol = comb_area / hull_a
            if len(cnt) >= 5:
                _, (rw, rh), _ = cv2.minAreaRect(cnt)
                comb_rect = comb_area / max(1.0, float(rw * rh))
            else:
                comb_rect = 1.0
            # Only merge if the combined mask is genuinely convex & brick-like
            if comb_sol >= min_comb_sol and comb_rect >= min_comb_rect and comb_sol >= min(si["solidity"], sj["solidity"]) - 0.04:
                work[i]["mask"][uy0:uy1, ux0:ux1] = comb_sub
                alive[j] = False
                stats[i] = _stats(work[i]["mask"], (ux0, uy0, ux1 - ux0, uy1 - uy0))
                merged_n += 1

    out: list[dict[str, Any]] = []
    for det, st, ok in zip(work, stats, alive):
        if not ok:
            continue
        det["area"] = int(st["area"])
        _refresh_poly_bbox(det, st["bbox"])
        out.append(det)
    return out, {"absorbed": absorbed_n, "merged_faces": merged_n}


def _refresh_poly_bbox(det: dict[str, Any], bounds: tuple[int, int, int, int] | None = None) -> None:
    full_mask = det["mask"]
    if bounds is not None:
        x0, y0, x1, y1 = bounds
        sub = full_mask[y0:y1, x0:x1].astype(np.uint8)
        cnts, _ = cv2.findContours(sub, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        ox, oy = x0, y0
    else:
        sub = full_mask.astype(np.uint8)
        cnts, _ = cv2.findContours(sub, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        ox, oy = 0, 0
    if not cnts:
        return
    cnt = max(cnts, key=cv2.contourArea)
    peri = cv2.arcLength(cnt, True)
    eps = max(0.8, 0.008 * peri)
    approx = cv2.approxPolyDP(cnt, eps, True)
    while len(approx) > 64 and eps < peri * 0.08:
        eps *= 1.35
        approx = cv2.approxPolyDP(cnt, eps, True)
    det["polygon"] = [[int(p[0][0] + ox), int(p[0][1] + oy)] for p in approx]
    x, y, w, h = cv2.boundingRect(cnt)
    det["bbox"] = [int(x + ox), int(y + oy), int(w), int(h)]
