"""Automatic brick instance segmentation using SAM-family mask generation."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import pickle
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import torch
from PIL import Image

try:
    from transformers import pipeline
except Exception:  # pragma: no cover - import error is reported when loading
    pipeline = None


DEFAULT_MODEL = "facebook/sam2.1-hiera-small"
VERSION = "pinsha-recogniser/0.2+sam2.1-hiera-small+dinov2-shape"
# Pixel thresholds below were tuned on uploads with a 1024 px long side. Larger uploads
# (up to 2048 px) scale them by long_side / REFERENCE_SIDE (never below 1, so <= 1024 px
# images behave exactly as before).
REFERENCE_SIDE = 1024


def pixel_scale(height: int, width: int) -> float:
    return max(1.0, max(height, width) / REFERENCE_SIDE)


@dataclass
class MaskItem:
    mask: np.ndarray  # tile-local bool array
    origin: tuple[int, int]  # x, y in full image
    score: float
    area: int = 0
    bbox_local: tuple[int, int, int, int] = (0, 0, 0, 0)

    def __post_init__(self) -> None:
        if self.area == 0:
            self.area = int(self.mask.sum())
        if self.bbox_local == (0, 0, 0, 0):
            ys, xs = np.nonzero(self.mask)
            if len(xs):
                x0, x1 = int(xs.min()), int(xs.max()) + 1
                y0, y1 = int(ys.min()), int(ys.max()) + 1
                self.bbox_local = (x0, y0, x1 - x0, y1 - y0)

    @property
    def bbox(self) -> tuple[int, int, int, int]:
        x, y, w, h = self.bbox_local
        ox, oy = self.origin
        return (x + ox, y + oy, w, h)


@dataclass
class SegmentationResult:
    detections: list[dict[str, Any]]
    raw_count: int
    filtered_count: int
    merged_count: int
    final_count: int
    elapsed_s: float
    crowded: bool
    settings: dict[str, Any]


class BrickSegmenter:
    def __init__(
        self,
        model_id: str = DEFAULT_MODEL,
        device: str | None = None,
        points_per_crop: int = 20,
        points_per_batch: int = 64,
        grid_cols: int = 2,
        grid_rows: int = 2,
        overlap: float = 0.22,
        pred_iou_thresh: float = 0.70,
        stability_score_thresh: float = 0.85,
        dtype: torch.dtype | None = None,
        adaptive_dense: bool = True,
        tile_target: int = 0,
        remove_shadows: bool = False,
        merge_fragments: bool = False,
        contour_config: dict[str, Any] | None = None,
        _pipe: Any | None = None,
    ) -> None:
        if pipeline is None:
            raise RuntimeError("transformers pipeline is unavailable")
        if device is None:
            device = "mps" if torch.backends.mps.is_available() else "cpu"
        self.model_id = model_id
        self.device = device
        self.points_per_crop = points_per_crop
        self.points_per_batch = points_per_batch
        self.grid_cols = grid_cols
        self.grid_rows = grid_rows
        self.overlap = overlap
        self.pred_iou_thresh = pred_iou_thresh
        self.stability_score_thresh = stability_score_thresh
        self.dtype = dtype
        self.adaptive_dense = adaptive_dense
        self.remove_shadows = bool(remove_shadows)
        self.merge_fragments = bool(merge_fragments)
        self.contour_config = dict(contour_config or {})
        # SAM resizes every tile to 1024 px. Optional: for uploads larger than ~1280 px the
        # grid grows until a tile (with overlap) is about `tile_target` px. Off by default
        # (0): at 2048 px a 2x2 tile is ~1250 px, i.e. SAM already sees 1.6x the detail of
        # a 1024 px upload, and a 2x3 grid cost ~40 % more time for the same detections
        # (PROGRESS.md, v2 decision M4-2).
        self.tile_target = tile_target
        self._fine_segmenter: BrickSegmenter | None = None
        if _pipe is not None:
            self.pipe = _pipe
        else:
            kwargs = {"dtype": dtype} if dtype is not None else {}
            self.pipe = pipeline("mask-generation", model=model_id, device=device, **kwargs)
            if dtype == torch.float16:
                # transformers' SAM2 postprocessor casts boxes to fp32 but not scores;
                # torchvision NMS requires both to share one dtype.
                original_post_process = self.pipe.image_processor.post_process_for_mask_generation

                def post_process_with_float_scores(all_masks, all_scores, all_boxes, crops_nms_thresh):
                    if isinstance(all_scores, torch.Tensor) and all_scores.dtype != torch.float32:
                        all_scores = all_scores.float()
                    return original_post_process(all_masks, all_scores, all_boxes, crops_nms_thresh)

                self.pipe.image_processor.post_process_for_mask_generation = post_process_with_float_scores

    def grid_for(self, width: int, height: int) -> tuple[int, int]:
        cols, rows = self.grid_cols, self.grid_rows
        if self.tile_target and max(width, height) > REFERENCE_SIDE * 1.25:
            cols = max(cols, int(np.ceil(width * (1 + self.overlap) / self.tile_target)))
            rows = max(rows, int(np.ceil(height * (1 + self.overlap) / self.tile_target)))
        return cols, rows

    def tiles(self, width: int, height: int) -> list[tuple[int, int, int, int]]:
        out: list[tuple[int, int, int, int]] = []
        cols, rows = self.grid_for(width, height)
        tw = width / cols
        th = height / rows
        ox = tw * self.overlap
        oy = th * self.overlap
        for row in range(rows):
            for col in range(cols):
                x0 = max(0, int(np.floor(col * tw - ox)))
                y0 = max(0, int(np.floor(row * th - oy)))
                x1 = min(width, int(np.ceil((col + 1) * tw + ox)))
                y1 = min(height, int(np.ceil((row + 1) * th + oy)))
                out.append((x0, y0, x1, y1))
        return out

    def raw_masks(self, image: Image.Image) -> list[MaskItem]:
        arr = np.asarray(image.convert("RGB"))
        h, w = arr.shape[:2]
        cache_dir = os.environ.get("RAW_MASK_CACHE")
        cache_path: Path | None = None
        if cache_dir:
            settings = (
                self.model_id,
                self.points_per_crop,
                self.grid_for(w, h),
                self.overlap,
                self.pred_iou_thresh,
                self.stability_score_thresh,
            )
            key = hashlib.sha1(arr.tobytes() + repr(settings).encode()).hexdigest()
            cache_path = Path(cache_dir) / f"{key}.pkl"
            if cache_path.exists():
                packed = pickle.loads(cache_path.read_bytes())
                restored: list[MaskItem] = []
                for tile_shape, origin, score, bbox_local, area, bits in packed:
                    bx, by, bw, bh = bbox_local
                    full_tile = np.zeros(tile_shape, dtype=bool)
                    sub = np.unpackbits(bits, count=bw * bh).reshape((bh, bw)).astype(bool)
                    full_tile[by : by + bh, bx : bx + bw] = sub
                    restored.append(MaskItem(full_tile, origin, float(score), int(area), bbox_local))
                return restored
        items: list[MaskItem] = []
        for x0, y0, x1, y1 in self.tiles(w, h):
            crop = image.crop((x0, y0, x1, y1))
            output = self.pipe(
                crop,
                points_per_crop=self.points_per_crop,
                points_per_batch=self.points_per_batch,
                crops_nms_thresh=0.7,
                pred_iou_thresh=self.pred_iou_thresh,
                stability_score_thresh=self.stability_score_thresh,
            )
            scores = output.get("scores")
            if isinstance(scores, torch.Tensor):
                score_list = scores.detach().cpu().tolist()
            else:
                score_list = [1.0] * len(output.get("masks", []))
            for mask, score in zip(output.get("masks", []), score_list):
                if isinstance(mask, torch.Tensor):
                    m = mask.detach().cpu().numpy().astype(bool)
                else:
                    m = np.asarray(mask).astype(bool)
                if m.ndim == 3:
                    m = m.squeeze()
                if m.shape != (y1 - y0, x1 - x0):
                    m = cv2.resize(m.astype(np.uint8), (x1 - x0, y1 - y0), interpolation=cv2.INTER_NEAREST).astype(bool)
                if m.any():
                    items.append(MaskItem(m, (x0, y0), float(score)))
        if cache_path is not None:
            packed = []
            for it in items:
                bx, by, bw, bh = it.bbox_local
                sub = it.mask[by : by + bh, bx : bx + bw]
                packed.append((it.mask.shape, it.origin, it.score, it.bbox_local, it.area, np.packbits(sub)))
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            tmp_path = cache_path.with_suffix(f".{os.getpid()}.tmp")
            tmp_path.write_bytes(pickle.dumps(packed))
            tmp_path.replace(cache_path)
        return items

    @staticmethod
    def _intersection(a: MaskItem, b: MaskItem) -> int:
        ax, ay, aw, ah = a.bbox
        bx, by, bw, bh = b.bbox
        x0 = max(ax, bx)
        y0 = max(ay, by)
        x1 = min(ax + aw, bx + bw)
        y1 = min(ay + ah, by + bh)
        if x1 <= x0 or y1 <= y0:
            return 0
        aox, aoy = a.origin
        box, boy = b.origin
        am = a.mask[y0 - aoy : y1 - aoy, x0 - aox : x1 - aox]
        bm = b.mask[y0 - boy : y1 - boy, x0 - box : x1 - box]
        if am.shape != bm.shape:
            return 0
        return int(np.logical_and(am, bm).sum())

    @classmethod
    def nms(
        cls,
        items: list[MaskItem],
        iou_thresh: float = 0.32,
        contain_thresh: float = 0.60,
        image_shape: tuple[int, int] | None = None,
    ) -> list[MaskItem]:
        """Greedy score-ordered mask NMS using a label canvas.

        A pairwise implementation was too slow for hundreds of overlapping SAM
        proposals. The canvas stores the highest-priority accepted mask at each
        pixel; this is approximate where accepted masks overlap one another, but
        is effective for duplicate/nested proposals and runs in linear mask area.
        """
        if not items:
            return []
        ordered = sorted(items, key=lambda z: (z.score, z.area), reverse=True)
        if image_shape is None:
            h = max(it.origin[1] + it.mask.shape[0] for it in items)
            w = max(it.origin[0] + it.mask.shape[1] for it in items)
            image_shape = (h, w)
        labels = np.full(image_shape, -1, dtype=np.int16)
        kept: list[MaskItem] = []
        for cand in ordered:
            ox, oy = cand.origin
            mh, mw = cand.mask.shape
            sub = labels[oy : oy + mh, ox : ox + mw]
            overlap_counts = np.bincount(sub[cand.mask].ravel() + 1, minlength=len(kept) + 1)
            drop = False
            for old_idx in np.nonzero(overlap_counts[1:])[0].tolist():
                inter = int(overlap_counts[old_idx + 1])
                old = kept[old_idx]
                union = cand.area + old.area - inter
                iou = inter / max(1, union)
                containment = inter / max(1, min(cand.area, old.area))
                if iou >= iou_thresh or containment >= contain_thresh:
                    drop = True
                    break
            if not drop:
                kept.append(cand)
                sub[cand.mask] = len(kept) - 1
        return kept

    @staticmethod
    def features(item: MaskItem, image: np.ndarray) -> dict[str, Any]:
        # Tiles are wholly inside the source image, so all geometry can be computed
        # tile-locally. Avoiding a full-image temporary per raw mask is important:
        # SAM returns hundreds of candidates and full-image contour extraction dominates
        # the pipeline otherwise.
        ox, oy = item.origin
        mh, mw = item.mask.shape
        tile_img = image[oy : oy + mh, ox : ox + mw]
        mask = item.mask
        area = float(mask.sum())
        ys, xs = np.nonzero(mask)
        if not len(xs):
            return {"area": 0.0}
        lx0, lx1 = int(xs.min()), int(xs.max()) + 1
        ly0, ly1 = int(ys.min()), int(ys.max()) + 1
        bw, bh = lx1 - lx0, ly1 - ly0
        contours, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        contour = max(contours, key=cv2.contourArea) if contours else np.empty((0, 1, 2), dtype=np.int32)
        hull = cv2.convexHull(contour) if len(contour) else contour
        hull_area = float(cv2.contourArea(hull)) if len(hull) else 0.0
        solidity = area / max(1.0, hull_area)
        extent = area / max(1.0, float(bw * bh))
        aspect = max(bw / max(1, bh), bh / max(1, bw))
        pixels = tile_img[mask]
        if len(pixels):
            mean_rgb = pixels.mean(axis=0)
            std_rgb = float(pixels.astype(np.float32).std(axis=0).mean())
        else:
            mean_rgb = np.zeros(3)
            std_rgb = 0.0
        gx0, gy0 = lx0 + ox, ly0 + oy
        gx1, gy1 = gx0 + bw, gy0 + bh
        touch_border = bool(gx0 <= 1 or gy0 <= 1 or gx1 >= image.shape[1] - 1 or gy1 >= image.shape[0] - 1)

        boundary_delta = 0.0
        edge_density = 0.0
        warmth = float(mean_rgb[0] - mean_rgb[2]) if len(pixels) else 0.0
        return {
            "area": area,
            "bbox_area": float(bw * bh),
            "width": float(bw),
            "height": float(bh),
            "solidity": float(solidity),
            "extent": float(extent),
            "aspect": float(aspect),
            "std_rgb": std_rgb,
            "mean_rgb": [float(x) for x in mean_rgb],
            "warmth": warmth,
            "boundary_delta": boundary_delta,
            "edge_density": edge_density,
            "touch_border": float(touch_border),
            "global_bbox": (gx0, gy0, bw, bh),
        }

    @staticmethod
    def background_stats(image: np.ndarray) -> tuple[np.ndarray, float]:
        h, w = image.shape[:2]
        b = max(4, min(h, w) // 50)
        border = np.concatenate(
            [image[:b].reshape(-1, 3), image[-b:].reshape(-1, 3), image[:, :b].reshape(-1, 3), image[:, -b:].reshape(-1, 3)],
            axis=0,
        )
        med = np.median(border, axis=0)
        spread = float(np.median(np.linalg.norm(border.astype(float) - med, axis=1)))
        return med, spread

    def filter_items(self, items: list[MaskItem], image: np.ndarray) -> tuple[list[MaskItem], list[dict[str, Any]]]:
        h, w = image.shape[:2]
        img_area = float(h * w)
        area_scale = pixel_scale(h, w) ** 2
        bg, bg_spread = self.background_stats(image)
        raw_meta: list[dict[str, Any]] = []
        for item in items:
            ox, oy = item.origin
            mh, mw = item.mask.shape
            tile_img = image[oy : oy + mh, ox : ox + mw]
            pixels = tile_img[item.mask]
            raw_meta.append(
                {
                    "item": item,
                    "bbox": (ox, oy, mw, mh),
                    "area": float(item.area),
                    "mean_rgb": pixels.mean(axis=0) if len(pixels) else np.zeros(3),
                }
            )
        kept: list[MaskItem] = []
        infos: list[dict[str, Any]] = []
        if self.merge_fragments:
            max_area_frac = float(self.contour_config.get("max_area_frac", 0.065))
            max_dim_frac = float(self.contour_config.get("max_dim_frac", 0.48))
        else:
            max_area_frac = 0.012
            max_dim_frac = 0.24
        for item in items:
            # Cheap geometric rejects first; contour/colour feature extraction is
            # measurable across hundreds of SAM proposals.
            area = float(item.area)
            bx, by, bw0, bh0 = item.bbox
            reject = None
            if area < 70 * area_scale:
                reject = "tiny"
            elif area > img_area * max_area_frac:
                reject = "huge"
            elif max(bw0, bh0) > max(h, w) * max_dim_frac:
                reject = "long_dimension"
            if reject is not None:
                feat = {"area": area, "width": float(bw0), "height": float(bh0)}
                item.feature = feat
                info = dict(feat)
                info["reject"] = reject
                infos.append(info)
                continue
            feat = self.features(item, image)
            item.feature = feat
            area = feat.get("area", 0.0)
            if feat.get("solidity", 0) < 0.43:
                reject = "low_solidity"
            elif feat.get("aspect", 99) > 9.0:
                reject = "aspect"
            elif feat.get("extent", 0) < 0.16:
                reject = "sparse"
            elif area > img_area * 0.006 and feat.get("std_rgb", 0) > 58:
                reject = "mixed_colours"
            elif self.merge_fragments and area > img_area * 0.012 and feat.get("solidity", 0) < float(self.contour_config.get("large_min_solidity", 0.58)):
                reject = "large_irregular"
            if reject is None and bg_spread < 28:
                dist = float(np.linalg.norm(np.asarray(feat.get("mean_rgb", [0, 0, 0]), dtype=float) - bg))
                if dist < 10.5 and area > 120 * area_scale:
                    reject = "background_colour"
            info = dict(feat)
            info["reject"] = reject
            infos.append(info)
            if reject is None:
                kept.append(item)
        for item in kept:
            feat = item.feature
            area = float(feat.get("area", 0.0))
            if area <= 0 or area > 5000 * area_scale:
                continue
            ox, oy = item.origin
            mh, mw = item.mask.shape
            small_mean = np.asarray(feat.get("mean_rgb", [0, 0, 0]), dtype=float)
            inside_parent = False
            for meta in raw_meta:
                parent = meta["item"]
                if parent is item or meta["area"] < area * 4:
                    continue
                px, py, pw, ph = meta["bbox"]
                if not (px <= ox + 1 and py <= oy + 1 and px + pw >= ox + mw - 1 and py + ph >= oy + mh - 1):
                    continue
                if float(np.linalg.norm(np.asarray(meta["mean_rgb"], dtype=float) - small_mean)) > 35.0:
                    continue
                ix0, iy0 = max(px, ox), max(py, oy)
                ix1, iy1 = min(px + pw, ox + mw), min(py + ph, oy + mh)
                if ix1 <= ix0 or iy1 <= iy0:
                    continue
                small_sub = item.mask[iy0 - oy : iy1 - oy, ix0 - ox : ix1 - ox]
                parent_sub = parent.mask[iy0 - py : iy1 - py, ix0 - px : ix1 - px]
                if small_sub.shape != parent_sub.shape:
                    continue
                inside = float(np.logical_and(small_sub, parent_sub).sum()) / max(1.0, float(small_sub.sum()))
                if inside >= 0.75:
                    inside_parent = True
                    break
            feat["inside_same_colour_parent"] = bool(inside_parent)
        return kept, infos

    @staticmethod
    def polygon_and_bbox(item: MaskItem, shape: tuple[int, int]) -> tuple[list[list[int]], list[int], np.ndarray]:
        full = np.zeros(shape, dtype=np.uint8)
        ox, oy = item.origin
        x0 = max(0, ox)
        y0 = max(0, oy)
        x1 = min(shape[1], ox + item.mask.shape[1])
        y1 = min(shape[0], oy + item.mask.shape[0])
        if x1 <= x0 or y1 <= y0:
            return [], [0, 0, 0, 0], full.astype(bool)
        full[y0:y1, x0:x1] = item.mask[y0 - oy : y1 - oy, x0 - ox : x1 - ox].astype(np.uint8)
        contours, _ = cv2.findContours(full, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not contours:
            return [], [0, 0, 0, 0], full.astype(bool)
        contour = max(contours, key=cv2.contourArea)
        peri = cv2.arcLength(contour, True)
        epsilon = max(0.8, 0.008 * peri)
        approx = cv2.approxPolyDP(contour, epsilon, True)
        while len(approx) > 64 and epsilon < peri * 0.08:
            epsilon *= 1.35
            approx = cv2.approxPolyDP(contour, epsilon, True)
        polygon = [[int(p[0][0]), int(p[0][1])] for p in approx]
        x, y, w, h = cv2.boundingRect(contour)
        return polygon, [int(x), int(y), int(w), int(h)], full.astype(bool)

    def segment(self, image: Image.Image) -> SegmentationResult:
        start = time.perf_counter()
        arr = np.asarray(image.convert("RGB"))
        t0 = time.perf_counter()
        raw = self.raw_masks(image)
        t1 = time.perf_counter()
        prefiltered, preinfos = self.filter_items(raw, arr)
        t2 = time.perf_counter()
        merged = self.nms(prefiltered, image_shape=arr.shape[:2])
        t3 = time.perf_counter()
        # NMS only discards proposals; it never changes a mask, so the same
        # filtering pass does not need to run twice.
        final = merged
        detections: list[dict[str, Any]] = []
        union = np.zeros(arr.shape[:2], dtype=bool)
        coverage = np.zeros(arr.shape[:2], dtype=np.uint16)
        for item in final:
            polygon, bbox, full = self.polygon_and_bbox(item, arr.shape[:2])
            if not polygon or bbox[2] <= 0 or bbox[3] <= 0:
                continue
            coverage[full] += 1
            union |= full
            cx = bbox[0] + bbox[2] / 2
            cy = bbox[1] + bbox[3] / 2
            detections.append(
                {
                    "bbox": bbox,
                    "polygon": polygon,
                    "mask": full,
                    "mask_score": float(item.score),
                    "area": int(full.sum()),
                    "feature": getattr(item, "feature", {}),
                    "sort": (cy, cx),
                }
            )
        clean_stats: dict[str, Any] = {}
        scale = pixel_scale(*arr.shape[:2])
        if self.remove_shadows:
            from api.contour_clean import trim_attached_shadows
            detections, sh_stats = trim_attached_shadows(arr, detections, scale=scale, config=self.contour_config)
            clean_stats["shadow"] = sh_stats
        if self.merge_fragments:
            from api.contour_clean import filter_background_clutter, merge_same_brick_fragments
            if bool(self.contour_config.get("filter_bg_clutter", True)):
                detections, bg_dropped = filter_background_clutter(arr, detections, scale=scale, config=self.contour_config)
                clean_stats["bg_clutter_dropped"] = bg_dropped
            detections, mg_stats = merge_same_brick_fragments(arr, detections, scale=scale, config=self.contour_config)
            clean_stats["merge"] = mg_stats
        if self.remove_shadows or self.merge_fragments:
            for det in detections:
                bx, by, bw, bh = det["bbox"]
                det["sort"] = (by + bh / 2, bx + bw / 2)
            union = np.zeros(arr.shape[:2], dtype=bool)
            coverage = np.zeros(arr.shape[:2], dtype=np.uint16)
            for det in detections:
                m = det["mask"]
                coverage[m] += 1
                union |= m
        detections.sort(key=lambda d: d["sort"])
        for idx, det in enumerate(detections, 1):
            det["id"] = f"d{idx}"
            det.pop("sort", None)
            det["studs"] = []
        try:
            from api.measure import extract_stud_candidates
            studs = extract_stud_candidates(raw, detections, arr.shape[:2])
            for st in studs:
                pidx = int(st.get("parent_idx", -1))
                if 0 <= pidx < len(detections):
                    detections[pidx]["studs"].append(st)
        except Exception:
            pass
        gray = cv2.cvtColor(arr, cv2.COLOR_RGB2GRAY)
        dark_fraction = float((gray < 35).mean())
        union_share = float(union.mean())
        # density per megapixel of a 1024 px upload (scale-free for larger uploads)
        ref_mp = arr.shape[0] * arr.shape[1] / 1_000_000 / pixel_scale(*arr.shape[:2]) ** 2
        density = len(detections) / max(0.2, ref_mp)
        overlap_ratio = float(max(0, int((coverage > 1).sum()))) / max(1.0, float(union.sum()))
        crowded = bool(union_share > 0.20 or overlap_ratio > 0.08 or density > 260 or dark_fraction > 0.24)
        elapsed = time.perf_counter() - start
        # Sparse photos stay on the faster 2x2 pass. A moderately high accepted
        # density indicates a heap of small pieces; for those, spend the extra
        # crowded-image budget on a finer 3x3 pass. Extremely high density usually
        # means the first pass is already fragmenting studs/texture, where the fine
        # pass adds little useful recall but doubles runtime.
        density_trigger = len(detections) / max(0.2, ref_mp)
        if self.adaptive_dense and self.grid_cols == 2 and self.grid_rows == 2 and 120 < density_trigger < 400:
            if self._fine_segmenter is None:
                self._fine_segmenter = BrickSegmenter(
                    model_id=self.model_id,
                    device=self.device,
                    points_per_crop=16,
                    points_per_batch=self.points_per_batch,
                    grid_cols=3,
                    grid_rows=3,
                    tile_target=int(self.tile_target * 2 / 3) if self.tile_target else 0,
                    overlap=self.overlap,
                    pred_iou_thresh=self.pred_iou_thresh,
                    stability_score_thresh=self.stability_score_thresh,
                    dtype=self.dtype,
                    adaptive_dense=False,
                    remove_shadows=self.remove_shadows,
                    merge_fragments=self.merge_fragments,
                    contour_config=self.contour_config,
                    _pipe=self.pipe,
                )
            fine_result = self._fine_segmenter.segment(image)
            fine_result.elapsed_s += elapsed
            fine_result.settings["adaptive_first_pass_s"] = elapsed
            fine_result.settings["adaptive_first_pass_detections"] = len(detections)
            return fine_result
        return SegmentationResult(
            detections=detections,
            raw_count=len(raw),
            filtered_count=len(prefiltered),
            merged_count=len(merged),
            final_count=len(detections),
            elapsed_s=elapsed,
            crowded=crowded,
            settings={
                "model": self.model_id,
                "device": self.device,
                "grid": list(self.grid_for(arr.shape[1], arr.shape[0])),
                "overlap": self.overlap,
                "points_per_crop": self.points_per_crop,
                "points_per_batch": self.points_per_batch,
                "pred_iou_thresh": self.pred_iou_thresh,
                "stability_score_thresh": self.stability_score_thresh,
                "dtype": str(self.dtype),
                "remove_shadows": self.remove_shadows,
                "merge_fragments": self.merge_fragments,
                "clean_stats": clean_stats,
                "union_share": union_share,
                "density_per_megapixel": density,
                "adaptive_density_trigger": density_trigger,
                "overlap_ratio": overlap_ratio,
                "dark_fraction": dark_fraction,
                "stage_times": {
                    "model": round(t1 - t0, 3),
                    "filter1": round(t2 - t1, 3),
                    "nms": round(t3 - t2, 3),
                    "filter2": 0.0,
                },
            },
        )


def save_overlay(image: Image.Image, detections: list[dict[str, Any]], path: str | Path) -> None:
    arr = np.asarray(image.convert("RGB")).copy()
    rng = np.random.default_rng(12345)
    tint = arr.copy()
    for det in detections:
        colour = rng.integers(50, 255, size=3, dtype=np.uint8)
        mask = det.get("mask")
        if mask is not None:
            tint[mask] = (0.35 * arr[mask] + 0.65 * colour).astype(np.uint8)
        pts = np.array(det["polygon"], dtype=np.int32).reshape((-1, 1, 2))
        cv2.polylines(tint, [pts], True, tuple(int(x) for x in colour), 2, cv2.LINE_AA)
        x, y, w, h = det["bbox"]
        cv2.putText(tint, det["id"], (x, max(10, y - 2)), cv2.FONT_HERSHEY_SIMPLEX, 0.35, (255, 255, 255), 1, cv2.LINE_AA)
    out = cv2.cvtColor(tint, cv2.COLOR_RGB2BGR)
    cv2.imwrite(str(path), out)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("image")
    parser.add_argument("--out", required=True)
    parser.add_argument("--stats", default=None)
    parser.add_argument("--model", default=DEFAULT_MODEL)
    parser.add_argument("--device", default=None)
    parser.add_argument("--points", type=int, default=20)
    parser.add_argument("--batch", type=int, default=64)
    parser.add_argument("--cols", type=int, default=2)
    parser.add_argument("--rows", type=int, default=2)
    parser.add_argument("--overlap", type=float, default=0.22)
    parser.add_argument("--pred-iou", type=float, default=0.70)
    parser.add_argument("--stability", type=float, default=0.85)
    args = parser.parse_args()
    image = Image.open(args.image).convert("RGB")
    segmenter = BrickSegmenter(
        model_id=args.model,
        device=args.device,
        points_per_crop=args.points,
        points_per_batch=args.batch,
        grid_cols=args.cols,
        grid_rows=args.rows,
        overlap=args.overlap,
        pred_iou_thresh=args.pred_iou,
        stability_score_thresh=args.stability,
    )
    result = segmenter.segment(image)
    save_overlay(image, result.detections, args.out)
    stats = {
        "raw_count": result.raw_count,
        "filtered_count": result.filtered_count,
        "merged_count": result.merged_count,
        "final_count": result.final_count,
        "elapsed_s": result.elapsed_s,
        "crowded": result.crowded,
        "settings": result.settings,
        "detections": [
            {
                "id": d["id"],
                "bbox": d["bbox"],
                "area": d["area"],
                "mask_score": round(d["mask_score"], 4),
                "feature": d.get("feature", {}),
            }
            for d in result.detections
        ],
        "overlay": args.out,
    }
    print(json.dumps(stats, indent=2))
    if args.stats:
        Path(args.stats).write_text(json.dumps(stats, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
