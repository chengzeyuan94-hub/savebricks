"""Photo-specific surface model for rejecting SAM proposals before colour and shape inference."""
from __future__ import annotations

from dataclasses import dataclass

import cv2
import json
from functools import lru_cache
from pathlib import Path
import numpy as np
from PIL import Image



@dataclass
class Surface:
    compatible: np.ndarray
    distance: np.ndarray
    light: np.ndarray
    chroma: np.ndarray
    detail: np.ndarray
    edges: np.ndarray
    detail_cutoff: float
    reliable: bool


def _support_samples(lab, proposals):
    """Sample the frame and exposed gaps separately so a densely sampled border cannot dominate."""
    h, w = lab.shape[:2]
    stride = max(1, round(max(h, w) / 320))
    grid = lab[::stride, ::stride]
    covered = np.zeros(grid.shape[:2], np.uint8)
    for d in proposals:
        x, y, bw, bh = d["bbox"]
        x0, y0 = max(0, (x + stride - 1) // stride), max(0, (y + stride - 1) // stride)
        x1, y1 = min(covered.shape[1], (x + bw + stride - 1) // stride), min(covered.shape[0], (y + bh + stride - 1) // stride)
        if x1 > x0 and y1 > y0:
            covered[y0:y1, x0:x1] |= d["mask"][y0*stride:y1*stride:stride, x0*stride:x1*stride:stride]
    gaps = cv2.erode(1 - covered, np.ones((3, 3), np.uint8)).astype(bool)
    frame = np.zeros_like(covered)
    band = max(2, min(grid.shape[:2]) // 18)
    frame[:band] = 1
    frame[-band:] = 2
    frame[:, :band] = 3
    frame[:, -band:] = 4
    # Exclude detected pieces touching the frame when other exposed pixels exist there.
    outside = (frame > 0) & gaps
    edge = outside if outside.sum() >= max(64, (frame > 0).sum() / 5) else frame > 0
    inner = (frame == 0) & gaps
    border_pixels = grid[edge]
    gap_pixels = grid[inner]
    if len(gap_pixels) > len(border_pixels):
        gap_pixels = gap_pixels[np.linspace(0, len(gap_pixels) - 1, len(border_pixels), dtype=int)]
    points = np.concatenate((border_pixels, gap_pixels), axis=0)
    return points, border_pixels, frame[edge], gap_pixels


def estimate_surface(rgb, proposals):
    # OpenCV's 8-bit Lab is fast on full phone images. Use physical Lab units below.
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    lab[..., 0] *= 100.0 / 255
    lab[..., 1:] -= 128
    points, border, sides, gaps = _support_samples(lab, proposals)
    supported = np.zeros(lab.shape[:2], dtype=bool)
    nearest = np.full(lab.shape[:2], 99., np.float32)
    residual = np.ones(len(points), dtype=bool)
    # The second mode permits patterned mats and differently illuminated parts of the surface.
    for mode in range(2):
        remaining = points[residual]
        if len(remaining) < max(32, len(points) * .15):
            break
        widths = np.array([8, 5, 5], np.float32)
        bins, counts = np.unique(np.floor(remaining / widths).astype(np.int16), axis=0, return_counts=True)
        centre = (bins[np.argmax(counts)] + .5) * widths
        def envelope(p):
            return ((np.abs(p - centre) <= [21, 8, 8]).all(axis=-1))
        sample = remaining[envelope(remaining)]
        edge_ok = envelope(border)
        if (len(sample) < len(points)*.14 or
            sum(np.count_nonzero(edge_ok & (sides == side)) >= max(4, .09 * np.count_nonzero(sides == side)) for side in (1, 2, 3, 4)) < 2 or
            (len(gaps) > 64 and np.mean(envelope(gaps)) < .07)):
            break
        centre = np.median(sample, axis=0).astype(np.float32)
        cov = np.cov(sample.T) + np.diag([3.5**2, 2**2, 2**2])
        inv = np.linalg.inv(cov).astype(np.float32)
        def distance2(p):
            d = p - centre
            return np.sum((d @ inv) * d, axis=-1)
        dist = distance2(lab)
        np.minimum(nearest, dist, out=nearest)
        supported |= dist <= 11.34
        residual &= distance2(points) > 11.34
    light = lab[..., 0]
    detail = np.abs(light - cv2.GaussianBlur(light, (0, 0), 1.4))
    sample = detail[::4, ::4][supported[::4, ::4]]
    cutoff = max(2.4, float(np.percentile(sample, 91)) * 1.5) if len(sample) else 2.4
    edges = cv2.magnitude(cv2.Sobel(light, -1, 1, 0, ksize=3), cv2.Sobel(light, -1, 0, 1, ksize=3)) / 4
    return Surface(supported, nearest, light, lab[..., 1:], detail, edges, cutoff, bool(len(sample)))


def proposal_features(surface, det):
    x, y, w, h = det["bbox"]
    pad = max(3, min(12, round(min(w,h)*.16)))
    x0, y0 = max(0,x-pad), max(0,y-pad)
    ly = slice(y0, y+h+pad)
    lx = slice(x0, x+w+pad)
    mask = det["mask"][ly, lx].astype(np.uint8)
    n = int(mask.sum())
    if n < 4 or not surface.reliable:
        return np.zeros(21, np.float32)
    kernel = np.ones((3,3), np.uint8)
    eroded = cv2.erode(mask, kernel, iterations=max(1,min(4,round(min(w,h)*.07))),
                       borderType=cv2.BORDER_CONSTANT, borderValue=0).astype(bool)
    whole = mask.view(bool)
    interior = eroded if eroded.sum() >= max(5, n*.14) else whole
    inner_rim = whole & ~eroded
    if not inner_rim.any():
        inner_rim = whole
    outer = cv2.dilate(mask, kernel, iterations=pad).astype(bool) & ~whole
    outer_rim = cv2.dilate(mask, kernel, iterations=1).astype(bool) & ~whole
    if not outer.any():
        outer = inner_rim
        outer_rim = inner_rim
    compatible = surface.compatible[ly,lx]
    dist = np.minimum(36., surface.distance[ly,lx])
    detail = surface.detail[ly,lx]
    edges = surface.edges[ly,lx]
    light = surface.light[ly,lx]
    outside_floor = outer & compatible
    # Residual gradient within a piece tests studs/specular highlights. The outer ring
    # disambiguates an edge around a brick from an edge around a hole between bricks.
    foreign = float((~compatible[interior]).mean())
    outer_share = float(compatible[outer].mean())
    inner_share = 1-foreign
    inside_edge = edges[interior]
    outside_detail = float(np.median(detail[outside_floor])) if outside_floor.any() else surface.detail_cutoff/2
    outer_lum = float(np.median(light[outside_floor])) if outside_floor.any() else float(np.median(light[outer]))
    centre_lum = float(np.median(light[interior]))
    # A gap partially enclosing a coloured neighbour can contain both floor and plastic;
    # the shadows on a single tan/grey brick usually preserve its surface chromaticity.
    ab = surface.chroma[ly,lx]
    match = interior & compatible
    other = interior & ~compatible
    chroma_offset = 0.
    depth_offset = 0.
    detail_ratio = 0.
    if match.any() and other.any():
        inside_ab = np.median(ab[match], axis=0)
        outer_ab = np.median(ab[other], axis=0)
        chroma_offset = float(np.linalg.norm(inside_ab-outer_ab))
        depth = cv2.distanceTransform(mask, cv2.DIST_L2, 3)
        depth_offset = float((depth[match].mean()-depth[other].mean()) / max(1., depth.max()))
        detail_ratio = float(np.log1p(detail[match].mean()) - np.log1p(detail[other].mean()))
    spread_ab = np.std(ab[interior],axis=0)
    matched_detail = np.mean(detail[match] > surface.detail_cutoff) if match.any() else 0.
    rim_edge = .5*float(edges[inner_rim].mean()+edges[outer_rim].mean())
    # Compare outline strength to the amount of background continuation outside it.
    # A sharply enclosed patch surrounded by unrelated colours is common in piles.
    return np.array([
        compatible[whole].mean(), inner_share, outer_share, inner_share-outer_share,
        np.mean(dist[interior]) / 12, np.mean(dist[outer]) / 12,
        np.mean(detail[interior] > surface.detail_cutoff),
        np.mean((detail > surface.detail_cutoff)[interior] & compatible[interior]),
        np.log1p(np.mean(inside_edge)), np.log1p(np.std(light[interior])),
        np.log1p(abs(centre_lum-outer_lum))*outer_share,
        np.log1p(rim_edge)*outer_share,
        np.log1p(np.mean(detail[interior])) - np.log1p(outside_detail),
        np.log1p(rim_edge)-np.log1p(np.mean(inside_edge)),
        np.mean((edges[inner_rim] > max(4., surface.detail_cutoff*2.5))) * outer_share,
        np.log1p(chroma_offset), depth_offset, detail_ratio,
        np.log1p(float(np.linalg.norm(spread_ab))), float(matched_detail),
        float(np.percentile(dist[interior],25))/12,
    ], np.float32)


@lru_cache(maxsize=1)
def _operating_point():
    return json.loads(Path(__file__).with_name("background-calibration.json").read_text())


def proposal_score(surface, det):
    f = proposal_features(surface, det)
    calibration = _operating_point()
    # A high object/background decision needs affirmative surface-colour support.
    if .4*f[0]+.6*f[1] < calibration["minimum_share"]:
        return 0.
    z = calibration["intercept"]
    if "trees" in calibration:
        for tree in calibration["trees"]:
            node = tree[0]
            while len(node) > 1:
                feature, threshold, left, right = node
                node = tree[left if f[feature] <= threshold else right]
            z += node[0]
    else:
        z += float(np.dot(f, calibration["coefficients"]))
    return float(1/(1+np.exp(-np.clip(z,-30,30))))


def filter_background(image, detections):
    """Keep physical proposals and flag weak near-surface candidates for individual review."""
    if not detections:
        return [], {"rejected": 0, "review": 0}
    rgb = np.asarray(image.convert("RGB") if isinstance(image, Image.Image) else image, dtype=np.uint8)
    surface = estimate_surface(rgb, detections)
    kept = []
    rejected = review = 0
    calibration = _operating_point()
    for det in detections:
        score = proposal_score(surface, det)
        if score >= calibration["reject"]:
            rejected += 1
            continue
        det["background_risk"] = bool(score >= calibration["review"])
        review += int(det["background_risk"])
        kept.append(det)
    return kept, {"rejected": rejected, "review": review}
