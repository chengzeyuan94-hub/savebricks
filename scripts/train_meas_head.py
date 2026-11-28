"""Train Option B: MLP shape head augmented with physical measurement features.

Replays api/train.py's exact train/val split (same SEED, classes, data roots) so zero
held-out test images are touched. Adds the 12-D `measurement_feature_vector` for scene
crops (using perturbed GT px_per_stud + scale-dropout during training so the head is
robust to photo-scale error and works on single-brick photos with has_scale=0).
"""

from __future__ import annotations

import argparse
import json
import math
import pickle
import random
import shutil
import sys
import time
from collections import defaultdict
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import api.train as T
from api.measure import PhotoScale, measure_detection, measurement_feature_vector
from api.shape import (
    OTHER,
    DinoEmbedder,
    ShapeClassifier,
    geom_vector,
    load_parts,
    prepare_crop,
    prepare_reference_crop,
    rect_geometry,
)


def build_scene_meas(
    image: np.ndarray,
    mask: np.ndarray,
    bbox: list[int],
    gt_pps: float,
    rng: random.Random | None,
    scale_dropout: float,
) -> np.ndarray:
    if gt_pps <= 1e-3:
        return measurement_feature_vector(None)
    if rng is not None and rng.random() < scale_dropout:
        return measurement_feature_vector(None)
    pps = gt_pps
    if rng is not None:
        # Match empirical photo-scale estimation noise (~±6-8%)
        pps = gt_pps * math.exp(rng.gauss(0.0, 0.065))
    h, w = image.shape[:2]
    ps = PhotoScale(s0=float(pps), width=w, height=h, reliable=True)
    rect = rect_geometry(mask)
    det = {"bbox": bbox, "area": int(mask.sum())}
    meas = measure_detection(image, mask, rect, ps, det_studs=[])
    return measurement_feature_vector(meas)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-weights", default="weights/shape")
    ap.add_argument("--out", default="weights/recog-v3-optB")
    ap.add_argument("--classes", default="catalog/classes-23.json")
    ap.add_argument("--max-train-per-set", type=int, default=8000)
    ap.add_argument("--max-val-per-set", type=int, default=1600)
    ap.add_argument("--max-other-refs", type=int, default=2500)
    ap.add_argument("--real-public-other", type=int, default=3000)
    ap.add_argument("--scale-dropout", type=float, default=0.25)
    ap.add_argument("--cache-npz", default=".tmp/optB-features.npz")
    args = ap.parse_args()

    t0 = time.perf_counter()
    base_cfg = json.loads((Path(args.base_weights) / "config.json").read_text(encoding="utf-8"))
    backbone = base_cfg.get("backbone", "facebook/dinov2-base")
    labels = list(base_cfg["labels"])
    geom_mean = np.array(base_cfg["geom_mean"], dtype=np.float32)
    geom_scale = np.array(base_cfg["geom_scale"], dtype=np.float32)

    cache_path = Path(args.cache_npz)
    if cache_path.exists():
        print(f"[optB] loading cached features from {cache_path}", flush=True)
        z = np.load(cache_path, allow_pickle=True)
        x_tr, g_tr, m_tr, y_tr = z["x_tr"], z["g_tr"], z["m_tr"], z["y_tr"]
        x_va, g_va, m_va, y_va = z["x_va"], z["g_va"], z["m_va"], z["y_va"]
        src_va = z["src_va"]
    else:
        T.CLASSES = set(json.loads(Path(args.classes).read_text(encoding="utf-8"))["classes"])
        T.OTHER_SHARE = 0.28
        rng = random.Random(T.SEED)
        parts = load_parts(".")
        head_cat = T.head_catalogue(parts)

        ref_rows = T.read_index(Path("data/synth/refs/index.jsonl"))
        for row in ref_rows:
            if str(row.get("part", OTHER)) not in head_cat:
                row["part"] = OTHER
        if args.max_other_refs:
            others = [r for r in ref_rows if r["part"] == OTHER]
            random.Random(T.SEED + 5).shuffle(others)
            keep = {id(r) for r in others[: args.max_other_refs]}
            ref_rows = [r for r in ref_rows if r["part"] != OTHER or id(r) in keep]
        ref_train, ref_val = T.split_refs(ref_rows, rng)

        embedder = DinoEmbedder(backbone)
        batches_crops: list[np.ndarray] = []
        batches_meta: list[tuple[str, np.ndarray, np.ndarray, str, str]] = []
        embs_all: list[np.ndarray] = []
        meta_all: list[tuple[str, np.ndarray, np.ndarray, str, str]] = []

        def flush() -> None:
            if not batches_crops:
                return
            embs_all.append(embedder.embed(batches_crops, batch_size=64))
            meta_all.extend(batches_meta)
            batches_crops.clear()
            batches_meta.clear()

        def add(crop: np.ndarray, geom: dict[str, float], meas_v: np.ndarray, label: str, split: str, src: str) -> None:
            batches_crops.append(crop)
            batches_meta.append((split, geom_vector(geom), meas_v, label, src))
            if len(batches_crops) >= 256:
                flush()

        # 1. Refs (has_scale=0)
        for split, rows in (("train", ref_train), ("val", ref_val)):
            aug_rng = random.Random(T.SEED + (0 if split == "train" else 1))
            for row in rows:
                p = Path(row["file"])
                if not p.is_absolute():
                    p = Path("data/synth/refs") / p
                try:
                    rgba = np.asarray(Image.open(p).convert("RGBA"))
                    crop, geom = prepare_reference_crop(rgba)
                except Exception:
                    continue
                if split == "train":
                    crop = T.augment_shape_crop(crop, aug_rng)
                add(crop, geom, measurement_feature_vector(None), str(row.get("part", OTHER)), split, "refs")
        print(f"[optB] embedded refs: {len(meta_all) + len(batches_meta)}", flush=True)

        # 2. Synthetic scenes (three.js + Blender)
        for root_dir, tag in ((Path("data/synth"), ""), (Path("data/synth-bl"), "synth-bl:")):
            for setname in T.TRAIN_SETS:
                scanned = T.scan_scene_candidates(root_dir, setname, parts, tag)
                tr_rows, va_rows = T.split_scene_rows(scanned, rng, args.max_train_per_set, args.max_val_per_set)
                print(f"[optB] {root_dir}/{setname}: {len(tr_rows)} train / {len(va_rows)} val", flush=True)
                for split, rows in (("train", tr_rows), ("val", va_rows)):
                    aug_rng = random.Random(T.SEED + (10 if split == "train" else 11))
                    meas_rng = random.Random(T.SEED + (100 if split == "train" else 101))
                    by_group: dict[str, list[dict[str, Any]]] = defaultdict(list)
                    for r in rows:
                        by_group[r["group"]].append(r)
                    for group, items in sorted(by_group.items()):
                        first = items[0]
                        try:
                            image = np.asarray(Image.open(first["img"]).convert("RGB"))
                            idmap = T.id_map_array(first["instmap"])
                        except Exception:
                            continue
                        _cam = first["meta"].get("camera", {})
                        scene_pps = float(_cam.get("px_per_stud") or (float(_cam["px_per_1x2"]) / 2.0 if "px_per_1x2" in _cam else 0.0))
                        for r in items:
                            inst = r["inst"]
                            mask = idmap == int(inst["id"])
                            if not np.any(mask):
                                continue
                            shape_mask = T.perturb_shape_mask(mask, aug_rng) if split == "train" else mask
                            if not np.any(shape_mask):
                                continue
                            try:
                                crop, geom = prepare_crop(image, shape_mask, None)
                                if split == "train":
                                    crop = T.augment_shape_crop(crop, aug_rng)
                            except Exception:
                                continue
                            ys, xs = np.nonzero(shape_mask)
                            bbox = [int(xs.min()), int(ys.min()), int(xs.max() - xs.min() + 1), int(ys.max() - ys.min() + 1)]
                            inst_pps = float(inst.get("px_per_stud") or scene_pps)
                            mv = build_scene_meas(
                                image,
                                shape_mask,
                                bbox,
                                inst_pps,
                                meas_rng if split == "train" else None,
                                args.scale_dropout if split == "train" else 0.0,
                            )
                            add(crop, geom, mv, r["label"], split, f"{root_dir.name}/{setname}")

        # 3. Gdańsk single-brick train (has_scale=0)
        from eval.real_public import DATA as RP_DATA, cached_brick_mask

        real = T.scan_real_public(args.real_public_other)
        groups = sorted({r["group"] for r in real})
        random.Random(T.SEED + 9).shuffle(groups)
        val_groups = set(groups[: max(1, int(len(groups) * 0.15))])
        rtrain = [r for r in real if r["group"] not in val_groups]
        rval = [r for r in real if r["group"] in val_groups]
        print(f"[optB] real-public: {len(rtrain)} train / {len(rval)} val", flush=True)
        for split, rows in (("train", rtrain), ("val", rval)):
            aug_rng = random.Random(T.SEED + (20 if split == "train" else 21))
            for r in rows:
                try:
                    image = np.asarray(Image.open(r["img"]).convert("RGB"))
                    mask = cached_brick_mask(Path(r["img"]).relative_to(RP_DATA / "images").as_posix(), image)
                    crop, geom = prepare_crop(image, mask, None)
                except Exception:
                    continue
                if split == "train":
                    crop = T.augment_shape_crop(crop, aug_rng)
                add(crop, geom, measurement_feature_vector(None), r["label"], split, "real-public")

        flush()
        E = np.concatenate(embs_all, axis=0)
        tr_idx = [i for i, m in enumerate(meta_all) if m[0] == "train"]
        va_idx = [i for i, m in enumerate(meta_all) if m[0] == "val"]
        x_tr = E[tr_idx]
        g_tr = np.stack([meta_all[i][1] for i in tr_idx])
        m_tr = np.stack([meta_all[i][2] for i in tr_idx])
        y_tr = np.array([meta_all[i][3] for i in tr_idx], dtype=object)
        x_va = E[va_idx]
        g_va = np.stack([meta_all[i][1] for i in va_idx])
        m_va = np.stack([meta_all[i][2] for i in va_idx])
        y_va = np.array([meta_all[i][3] for i in va_idx], dtype=object)
        src_va = np.array([meta_all[i][4] for i in va_idx], dtype=object)
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        np.savez_compressed(cache_path, x_tr=x_tr, g_tr=g_tr, m_tr=m_tr, y_tr=y_tr, x_va=x_va, g_va=g_va, m_va=m_va, y_va=y_va, src_va=src_va)
        print(f"[optB] saved feature cache to {cache_path} ({time.perf_counter()-t0:.1f}s)", flush=True)

    # Normalize meas features using training rows with has_scale==1 (keep index 0 = has_scale unshifted)
    has_s = m_tr[:, 0] > 0.5
    meas_mean = np.zeros(12, dtype=np.float32)
    meas_scale = np.ones(12, dtype=np.float32)
    if has_s.any():
        meas_mean[1:] = m_tr[has_s, 1:].mean(axis=0)
        meas_scale[1:] = np.maximum(m_tr[has_s, 1:].std(axis=0), 1e-3)

    def build_x(x: np.ndarray, g: np.ndarray, m: np.ndarray) -> np.ndarray:
        gn = (g - geom_mean) / np.maximum(geom_scale, 1e-6)
        mn = np.where(m[:, :1] > 0.5, (m - meas_mean) / meas_scale, 0.0).astype(np.float32)
        mn[:, 0] = m[:, 0]
        return np.concatenate([x, gn, mn], axis=1).astype(np.float32)

    X_tr = build_x(x_tr, g_tr, m_tr)
    X_va = build_x(x_va, g_va, m_va)
    print(f"[optB] training NumpyMLP on {X_tr.shape} vs val {X_va.shape}", flush=True)
    head_meas, stats = T.train_torch_head(X_tr, y_tr, labels, X_va, y_va, seed=T.SEED)
    probs_va = head_meas.predict_proba(X_va)
    pred_va = np.array([labels[int(i)] for i in probs_va.argmax(axis=1)], dtype=object)
    for s in sorted(set(src_va)):
        mask_s = (src_va == s) & (y_va != OTHER)
        if mask_s.any():
            acc = float((pred_va[mask_s] == y_va[mask_s]).mean())
            print(f"[optB] val top-1 ({s}, n={int(mask_s.sum())}): {100*acc:.2f}%", flush=True)

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    for f in Path(args.base_weights).iterdir():
        if f.is_file():
            shutil.copy2(f, out / f.name)
    with (out / "head_meas.pkl").open("wb") as f:
        pickle.dump(head_meas, f)
    cfg = dict(base_cfg)
    cfg["meas_mean"] = meas_mean.tolist()
    cfg["meas_scale"] = meas_scale.tolist()
    cfg["scale_estimator"] = {"enabled": True}
    cfg["measurement_rerank"] = {"enabled": True, "mode": "head", "rule_weight": 0.0}
    cfg["optB_training"] = {"stats": stats, "scale_dropout": args.scale_dropout}
    (out / "config.json").write_text(json.dumps(cfg, indent=2), encoding="utf-8")
    print(f"[optB] wrote {out} in {time.perf_counter()-t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
