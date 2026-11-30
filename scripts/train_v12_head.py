"""Train v12 expanded shape head (41 classes + other) with physical measurement features.

Strictly preserves the exact 270 held-out synthetic validation scenes from v11/legacy
(`validation_images("catalog/classes-23.json", ...)`) and the Gdańsk `SPLIT.json`
train/test capture-group partition so zero validation or test images leak into training.
Also maps all newly added target moulds present in Gdańsk (including variant suffixes
3069b/4032a/3040b/3070b) so they are trained as true positives rather than `other`.
"""

from __future__ import annotations

import argparse
import json
import math
import pickle
import random
import time
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

import numpy as np
import torch
from PIL import Image

import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import api.train as T
from api.measure import PhotoScale, measure_detection, measurement_feature_vector
from api.shape import (
    OTHER,
    DinoEmbedder,
    NumpyDeepMLP,
    NumpyEnsemble,
    NumpyMLP,
    geom_vector,
    load_parts,
    prepare_crop,
    prepare_reference_crop,
    rect_geometry,
)
from eval.real_public import DATA as RP_DATA, cached_brick_mask
from eval.tune_pipeline_val import validation_images

REAL_PUBLIC_ALIAS = {
    "3069b": "3069",
    "4032a": "4032",
    "3040b": "3040",
    "3070b": "3070",
}


def map_real_public_folder(rel_path: str, target_set: set[str]) -> str:
    folder = rel_path.split("/")[1]
    for tok in folder.split("_"):
        mapped = REAL_PUBLIC_ALIAS.get(tok, tok)
        if mapped in target_set:
            return mapped
    return OTHER


def load_real_public_train(target_set: set[str], max_other: int, seed: int = 20261128) -> list[dict[str, Any]]:
    split = json.loads((RP_DATA / "SPLIT.json").read_text(encoding="utf-8"))
    tgt: list[dict[str, Any]] = []
    oth: list[dict[str, Any]] = []
    for rel, _orig_cls, grp in split["train"]:
        mapped = map_real_public_folder(rel, target_set)
        row = {"img": RP_DATA / "images" / rel, "rel": rel, "label": mapped, "group": f"real/{grp}"}
        if mapped != OTHER:
            tgt.append(row)
        else:
            oth.append(row)
    random.Random(seed).shuffle(oth)
    return tgt + oth[:max_other]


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
        pps = gt_pps * math.exp(rng.gauss(0.0, 0.065))
    h, w = image.shape[:2]
    ps = PhotoScale(s0=float(pps), width=w, height=h, reliable=True)
    rect = rect_geometry(mask, bbox=bbox)
    meas = measure_detection(image, mask, rect, ps, det_studs=[], bbox=bbox)
    return measurement_feature_vector(meas, include_sam_studs=False)


def cap_rows(rows: list[dict[str, Any]], max_n: int, other_share: float, rng: random.Random) -> list[dict[str, Any]]:
    xs = list(rows)
    rng.shuffle(xs)
    other_n = int(max_n * other_share)
    others = [r for r in xs if r["label"] == OTHER][:other_n]
    cats = [r for r in xs if r["label"] != OTHER][: max_n - len(others)]
    return cats + others


def train_deep_mlp(
    x: np.ndarray,
    y: np.ndarray,
    labels: list[str],
    xval: np.ndarray,
    yval: np.ndarray,
    h1: int = 768,
    h2: int = 384,
    epochs: int = 130,
    seed: int = T.SEED,
) -> tuple[NumpyDeepMLP, dict[str, float]]:
    torch.manual_seed(seed)
    random.seed(seed)
    np.random.seed(seed)
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    class_to_i = {c: i for i, c in enumerate(labels)}
    yi = torch.tensor([class_to_i[str(v)] for v in y], dtype=torch.long, device=device)
    xt = torch.tensor(x, dtype=torch.float32, device=device)
    xv = torch.tensor(xval, dtype=torch.float32, device=device)
    yv = torch.tensor([class_to_i[str(v)] for v in yval], dtype=torch.long, device=device)
    model = torch.nn.Sequential(
        torch.nn.Linear(x.shape[1], h1),
        torch.nn.LayerNorm(h1),
        torch.nn.GELU(approximate="tanh"),
        torch.nn.Dropout(0.18),
        torch.nn.Linear(h1, h2),
        torch.nn.LayerNorm(h2),
        torch.nn.GELU(approximate="tanh"),
        torch.nn.Dropout(0.12),
        torch.nn.Linear(h2, len(labels)),
    ).to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=1.5e-3, weight_decay=3e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=epochs, eta_min=5e-5)
    lossfn = torch.nn.CrossEntropyLoss(label_smoothing=0.01)
    best_acc = -1.0
    best_state = None
    batch = 512
    final_loss = 0.0
    for ep in range(epochs):
        perm = torch.randperm(len(xt), device=device)
        model.train()
        total_loss = 0.0
        for start in range(0, len(xt), batch):
            inds = perm[start : start + batch]
            opt.zero_grad(set_to_none=True)
            out = model(xt[inds])
            loss = lossfn(out, yi[inds])
            loss.backward()
            opt.step()
            total_loss += float(loss.detach().cpu()) * len(inds)
        sched.step()
        final_loss = total_loss / max(1, len(xt))
        if ep >= epochs // 2 or ep % 10 == 9:
            model.eval()
            with torch.no_grad():
                pred = model(xv).argmax(dim=1)
                acc = float((pred == yv).float().mean().cpu())
            if acc > best_acc:
                best_acc = acc
                best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
    assert best_state is not None
    blocks = [
        (
            best_state["0.weight"].numpy().T,
            best_state["0.bias"].numpy(),
            best_state["1.weight"].numpy(),
            best_state["1.bias"].numpy(),
        ),
        (
            best_state["4.weight"].numpy().T,
            best_state["4.bias"].numpy(),
            best_state["5.weight"].numpy(),
            best_state["5.bias"].numpy(),
        ),
    ]
    w_out = best_state["8.weight"].numpy().T
    b_out = best_state["8.bias"].numpy()
    return NumpyDeepMLP(blocks, w_out, b_out, labels), {
        "val_acc": best_acc,
        "epochs": epochs,
        "arch": f"{h1}x{h2}-LN-GELU",
        "final_loss": final_loss,
    }


def train_ensemble(
    x: np.ndarray,
    y: np.ndarray,
    labels: list[str],
    xval: np.ndarray,
    yval: np.ndarray,
    members: int = 4,
    h1: int = 768,
    h2: int = 384,
    epochs: int = 130,
    seed_base: int = T.SEED,
) -> tuple[NumpyEnsemble, dict[str, Any]]:
    models = []
    member_stats = []
    for k in range(members):
        m, st = train_deep_mlp(x, y, labels, xval, yval, h1=h1, h2=h2, epochs=epochs, seed=seed_base + k * 97)
        models.append(m)
        member_stats.append(st)
    ens = NumpyEnsemble(models, labels)
    probs = ens.predict_proba(xval)
    pred = np.array([labels[int(i)] for i in probs.argmax(axis=1)], dtype=object)
    ens_acc = float((pred == yval).mean())
    return ens, {"val_acc": ens_acc, "members": members, "arch": f"{members}x({h1}x{h2}-LN-GELU)", "member_stats": member_stats}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--classes", default="catalog/classes-41.json")
    ap.add_argument("--base-config", default="weights/recog-v3/config.json")
    ap.add_argument("--out", default="weights/recog-v4-stage")
    ap.add_argument("--max-train-per-set", type=int, default=16000)
    ap.add_argument("--max-val-per-set", type=int, default=2400)
    ap.add_argument("--max-other-refs", type=int, default=2500)
    ap.add_argument("--real-public-other", type=int, default=3500)
    ap.add_argument("--other-share", type=float, default=0.28)
    ap.add_argument("--scale-dropout", type=float, default=0.25)
    ap.add_argument("--h1", type=int, default=768)
    ap.add_argument("--h2", type=int, default=384)
    ap.add_argument("--members", type=int, default=4)
    ap.add_argument("--epochs", type=int, default=130)
    ap.add_argument("--cache-npz", default=".tmp/v12-41cls-features.npz")
    args = ap.parse_args()

    t0 = time.perf_counter()
    class_list = list(json.loads(Path(args.classes).read_text(encoding="utf-8"))["classes"])
    class_set = set(class_list)
    labels = class_list + [OTHER]
    base_cfg = json.loads(Path(args.base_config).read_text(encoding="utf-8"))
    backbone = base_cfg.get("backbone", "facebook/dinov2-base")

    cache_path = Path(args.cache_npz)
    if cache_path.exists():
        print(f"[v12] loading cached features from {cache_path}", flush=True)
        z = np.load(cache_path, allow_pickle=True)
        x_tr, g_tr, m_tr, y_tr = z["x_tr"], z["g_tr"], z["m_tr"], z["y_tr"]
        x_va, g_va, m_va, y_va = z["x_va"], z["g_va"], z["m_va"], z["y_va"]
        src_va = z["src_va"]
    else:
        # Lock the exact 270 held-out synthetic validation scenes before setting T.CLASSES!
        locked_val = validation_images("catalog/classes-23.json", 2500, 8000, 1600, 0.28)
        locked_val_stems = {
            key: {stem for _sd, stem in items}
            for key, items in locked_val.items()
        }
        print("[v12] locked val scenes:", {k: len(v) for k, v in locked_val_stems.items()}, flush=True)

        T.CLASSES = class_set
        T.OTHER_SHARE = args.other_share
        rng = random.Random(T.SEED + 12)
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

        # 1. Refs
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
        print(f"[v12] embedded refs: {len(meta_all) + len(batches_meta)} ({time.perf_counter()-t0:.1f}s)", flush=True)

        # 2. Synthetic scenes (strictly splitting by locked_val_stems)
        for root_dir, tag in ((Path("data/synth"), ""), (Path("data/synth-bl"), "synth-bl:")):
            for setname in T.TRAIN_SETS:
                key = f"{root_dir.name}/{setname}"
                val_stems = locked_val_stems[key]
                scanned = T.scan_scene_candidates(root_dir, setname, parts, tag)
                tr_all = [r for r in scanned if r["stem"] not in val_stems]
                va_all = [r for r in scanned if r["stem"] in val_stems]
                tr_rows = cap_rows(tr_all, args.max_train_per_set, args.other_share, rng)
                va_rows = cap_rows(va_all, args.max_val_per_set, args.other_share, rng)
                print(f"[v12] {key}: {len(tr_rows)} train (of {len(tr_all)}) / {len(va_rows)} val (of {len(va_all)})", flush=True)
                for split, rows in (("train", tr_rows), ("val", va_rows)):
                    aug_rng = random.Random(T.SEED + (10 if split == "train" else 11))
                    meas_rng = random.Random(T.SEED + (100 if split == "train" else 101))
                    by_group: dict[str, list[dict[str, Any]]] = defaultdict(list)
                    for r in rows:
                        by_group[r["group"]].append(r)
                    for _group, items in sorted(by_group.items()):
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
                            ys, xs = np.nonzero(shape_mask)
                            bbox = [int(xs.min()), int(ys.min()), int(xs.max() - xs.min() + 1), int(ys.max() - ys.min() + 1)]
                            try:
                                crop, geom = prepare_crop(image, shape_mask, bbox)
                                if split == "train":
                                    crop = T.augment_shape_crop(crop, aug_rng)
                            except Exception:
                                continue
                            inst_pps = float(inst.get("px_per_stud") or scene_pps)
                            mv = build_scene_meas(
                                image,
                                shape_mask,
                                bbox,
                                inst_pps,
                                meas_rng if split == "train" else None,
                                args.scale_dropout if split == "train" else 0.0,
                            )
                            add(crop, geom, mv, r["label"], split, key)
                print(f"[v12] done {key}, total={len(meta_all)+len(batches_meta)} ({time.perf_counter()-t0:.1f}s)", flush=True)

        # 3. Gdańsk single-brick train (39 mapped classes + non-41 other)
        real = load_real_public_train(class_set, args.real_public_other)
        groups = sorted({r["group"] for r in real})
        random.Random(T.SEED + 9).shuffle(groups)
        val_groups = set(groups[: max(1, int(len(groups) * 0.15))])
        rtrain = [r for r in real if r["group"] not in val_groups]
        rval = [r for r in real if r["group"] in val_groups]
        print(f"[v12] real-public: {len(rtrain)} train / {len(rval)} val", flush=True)
        for split, rows in (("train", rtrain), ("val", rval)):
            aug_rng = random.Random(T.SEED + (20 if split == "train" else 21))
            for r in rows:
                try:
                    image = np.asarray(Image.open(r["img"]).convert("RGB"))
                    mask = cached_brick_mask(r["rel"], image)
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
        print(f"[v12] saved feature cache to {cache_path} ({time.perf_counter()-t0:.1f}s)", flush=True)

    print(f"[v12] train={len(y_tr)} val={len(y_va)} classes={len(labels)-1}+other", flush=True)
    cls_counts = Counter(str(v) for v in y_tr)
    min_cls = min((cls_counts[c], c) for c in class_list)
    print(f"[v12] train min class count: {min_cls}, other={cls_counts[OTHER]}", flush=True)

    # Fit geom normalization on train
    geom_mean = g_tr.mean(axis=0).astype(np.float32)
    geom_scale = np.maximum(g_tr.std(axis=0), 1e-3).astype(np.float32)

    # Fit meas normalization on train rows with has_scale==1
    has_s = m_tr[:, 0] > 0.5
    meas_mean = np.zeros(12, dtype=np.float32)
    meas_scale = np.ones(12, dtype=np.float32)
    if has_s.any():
        meas_mean[1:] = m_tr[has_s, 1:].mean(axis=0)
        meas_scale[1:] = np.maximum(m_tr[has_s, 1:].std(axis=0), 1e-3)

    def build_base_x(x: np.ndarray, g: np.ndarray) -> np.ndarray:
        gn = (g - geom_mean) / np.maximum(geom_scale, 1e-6)
        return np.concatenate([x, gn], axis=1).astype(np.float32)

    def build_meas_x(x: np.ndarray, g: np.ndarray, m: np.ndarray) -> np.ndarray:
        gn = (g - geom_mean) / np.maximum(geom_scale, 1e-6)
        mn = np.where(m[:, :1] > 0.5, (m - meas_mean) / meas_scale, 0.0).astype(np.float32)
        mn[:, 0] = m[:, 0]
        return np.concatenate([x, gn, mn], axis=1).astype(np.float32)

    # 1. Train base head (used when photo scale is unavailable, e.g. single-brick photos)
    Xb_tr, Xb_va = build_base_x(x_tr, g_tr), build_base_x(x_va, g_va)
    print(f"[v12] training base {args.members}x DeepMLP on {Xb_tr.shape}...", flush=True)
    head_base, stats_base = train_ensemble(Xb_tr, y_tr, labels, Xb_va, y_va, members=args.members, h1=args.h1, h2=args.h2, epochs=args.epochs, seed_base=T.SEED + 100)
    pb_va = head_base.predict_proba(Xb_va)
    pred_b = np.array([labels[int(i)] for i in pb_va.argmax(axis=1)], dtype=object)
    for s in sorted(set(src_va)):
        ms = (src_va == s) & (y_va != OTHER)
        if ms.any():
            print(f"[v12] base val top-1 ({s}, n={int(ms.sum())}): {100*float((pred_b[ms] == y_va[ms]).mean()):.2f}%", flush=True)

    # 2. Train measurement-augmented head (Option B)
    Xm_tr, Xm_va = build_meas_x(x_tr, g_tr, m_tr), build_meas_x(x_va, g_va, m_va)
    print(f"[v12] training meas {args.members}x DeepMLP on {Xm_tr.shape}...", flush=True)
    head_meas, stats_meas = train_ensemble(Xm_tr, y_tr, labels, Xm_va, y_va, members=args.members, h1=args.h1, h2=args.h2, epochs=args.epochs, seed_base=T.SEED + 500)
    pm_va = head_meas.predict_proba(Xm_va)
    pred_m = np.array([labels[int(i)] for i in pm_va.argmax(axis=1)], dtype=object)
    for s in sorted(set(src_va)):
        ms = (src_va == s) & (y_va != OTHER)
        if ms.any():
            print(f"[v12] meas val top-1 ({s}, n={int(ms.sum())}): {100*float((pred_m[ms] == y_va[ms]).mean()):.2f}%", flush=True)

    # Also save prototypes for completeness (optional fallback)
    protos = []
    for c in labels:
        mc = y_tr == c
        v = x_tr[mc].mean(axis=0) if mc.any() else np.zeros(x_tr.shape[1], dtype=np.float32)
        v /= max(float(np.linalg.norm(v)), 1e-8)
        protos.append(v)

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    with (out / "head.pkl").open("wb") as f:
        pickle.dump(head_base, f)
    with (out / "head_meas.pkl").open("wb") as f:
        pickle.dump(head_meas, f)
    np.savez_compressed(out / "prototypes.npz", prototypes=np.stack(protos).astype(np.float32), labels=np.array(labels))

    cfg = {
        "version": 2,
        "backbone": backbone,
        "classifier": "head",
        "labels": labels,
        "classes": class_list,
        "prototype_temperature": 0.12,
        "knn_k": 15,
        "knn_temperature": 0.04,
        "geom_mean": geom_mean.tolist(),
        "geom_scale": geom_scale.tolist(),
        "meas_mean": meas_mean.tolist(),
        "meas_scale": meas_scale.tolist(),
        "batch_size": 64,
        "geometry_gate": dict(base_cfg.get("geometry_gate", {})),
        "size_voting": dict(base_cfg.get("size_voting", {})),
        "scale_estimator": {"enabled": True},
        "measurement_rerank": {"enabled": True, "mode": "head", "rule_weight": 0.0},
        "top_down_ambiguity": {"enabled": True},
        "agreement_confident": {"enabled": True},
        "segmentation": {"remove_shadows": False, "merge_fragments": True, "contour_config": {}},
        "fragment_guard": {"enabled": False},
        "thresholds": dict(base_cfg.get("thresholds", {})),
        "v12_training": {
            "classes_file": args.classes,
            "base_stats": stats_base,
            "meas_stats": stats_meas,
            "scale_dropout": args.scale_dropout,
            "train_rows": int(len(y_tr)),
            "val_rows": int(len(y_va)),
            "locked_val_scenes": "validation_images('catalog/classes-23.json', 2500, 8000, 1600, 0.28)",
        },
    }
    (out / "config.json").write_text(json.dumps(cfg, indent=2) + "\n", encoding="utf-8")
    print(f"[v12] wrote {out} in {time.perf_counter()-t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
