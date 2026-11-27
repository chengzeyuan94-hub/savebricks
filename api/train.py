"""Train the shape recogniser from synthetic references and scene crops.

Reproducible command:
    uv run python -m api.train
"""

from __future__ import annotations

import argparse
import json
import pickle
import random
import shutil
import time
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Iterable

import cv2
import numpy as np
import torch
from PIL import Image
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from api.colour import contextual_colour_feature, interior_pixels, scene_colour_context, selective_piece_colour_feature, srgb_to_lab, white_balance_gains
from api.shape import (
    OTHER,
    SHAPE_WEIGHTS,
    DinoEmbedder,
    NumpyMLP,
    ShapeClassifier,
    ambiguity_groups,
    contour_features,
    geom_vector,
    load_parts,
    prepare_crop,
    prepare_reference_crop,
)

SEED = 20260312
TRAIN_SETS = ["train-spread", "train-crowded"]
# Optional class restriction (--classes): every catalogue part outside it is trained as `other`.
CLASSES: set[str] | None = None
# Share of `other` crops kept per scene set (train and train-derived validation).
OTHER_SHARE = 0.28


def head_catalogue(parts: dict[str, dict[str, Any]]) -> set[str]:
    return set(parts) if CLASSES is None else {p for p in parts if p in CLASSES}


def read_index(path: Path) -> list[dict[str, Any]]:
    rows = []
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            if line.strip():
                rows.append(json.loads(line))
    return rows


def id_map_array(path: Path) -> np.ndarray:
    arr = np.asarray(Image.open(path).convert("RGB"), dtype=np.uint32)
    return arr[:, :, 0] + arr[:, :, 1] * 256 + arr[:, :, 2] * 65536


def instance_label(inst: dict[str, Any], catalogue: set[str]) -> str | None:
    raw = str(inst.get("part", ""))
    frac = float(inst.get("visible_frac", 1.0))
    if raw in catalogue and frac >= 0.6:
        return raw
    if raw.startswith("other") or frac < 0.5:
        return OTHER
    if raw not in catalogue and frac >= 0.6:
        return OTHER  # catalogue part outside the --classes restriction
    return None  # 0.5–0.6 catalogue fragments are neither clean positives nor negatives


def robust_median_rgb(pixels: np.ndarray) -> np.ndarray | None:
    if len(pixels) == 0:
        return None
    if len(pixels) > 12:
        lum = pixels.astype(np.float32) @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
        lo, hi = np.percentile(lum, [20, 88])
        trimmed = pixels[(lum >= lo) & (lum <= hi)]
        if len(trimmed) >= 5:
            pixels = trimmed
    return np.median(pixels.astype(np.float64), axis=0)


def robust_colour_lab(pixels: np.ndarray) -> np.ndarray | None:
    median = robust_median_rgb(pixels)
    if median is None:
        return None
    return srgb_to_lab(np.asarray(median))


def reference_colour_feature(rgba: np.ndarray) -> np.ndarray | None:
    mask = rgba[:, :, 3] > 20 if rgba.shape[2] == 4 else np.ones(rgba.shape[:2], dtype=bool)
    return robust_colour_lab(rgba[:, :, :3][mask])


def scene_colour_feature(image: np.ndarray, mask: np.ndarray, bbox: list[int] | None, gains: np.ndarray, context: np.ndarray | None = None) -> np.ndarray | None:
    pixels = interior_pixels(image, mask, bbox, trim=False)
    if not len(pixels):
        return None
    med = robust_median_rgb(pixels)
    if med is None:
        return None
    # Apply the same clamped photo-level white balance used at inference time.
    piece_feature, _ = selective_piece_colour_feature(pixels, gains)
    if context is not None:
        return contextual_colour_feature(piece_feature, context)
    return piece_feature[:3]


def augment_shape_crop(crop: np.ndarray, rng: random.Random) -> np.ndarray:
    """Diversify train crops with realistic blur, noise, compression and lighting.

    The stress ranges are deliberately broader than the train renderer's clean
    images; they are chosen as generic camera robustness augmentation, not from
    held-out scenes.
    """
    if rng.random() < 0.10:
        return crop
    neutral = np.all(crop == 128, axis=2)
    arr = crop.astype(np.float32) / 255.0
    exposure = rng.uniform(0.62, 1.45)
    temperature = rng.uniform(-1.55, 1.55)
    gains = np.array(
        [
            1.0 + 0.13 * temperature + rng.uniform(-0.045, 0.045),
            1.0 + 0.02 * temperature + rng.uniform(-0.025, 0.025),
            1.0 - 0.13 * temperature + rng.uniform(-0.045, 0.045),
        ],
        dtype=np.float32,
    )
    arr = arr * exposure * gains.reshape(1, 1, 3)
    arr = np.clip(arr, 0.0, 1.0)
    gamma = rng.uniform(0.78, 1.22)
    arr = np.power(arr, gamma)
    contrast = rng.uniform(0.68, 1.42)
    arr = np.clip((arr - 0.5) * contrast + 0.5, 0.0, 1.0)
    saturation = rng.uniform(0.45, 1.25)
    if saturation != 1.0:
        grey = (arr * np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)).sum(axis=2, keepdims=True)
        arr = grey + (arr - grey) * saturation
    if rng.random() < 0.30:
        grey = (arr * np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)).sum(axis=2, keepdims=True)
        arr = np.repeat(grey, 3, axis=2)
    out = (np.clip(arr, 0.0, 1.0) * 255.0).astype(np.uint8)
    if rng.random() < 0.62:
        sigma = rng.uniform(0.15, 1.65)
        k = int(np.ceil(sigma * 2.0)) * 2 + 1
        out = cv2.GaussianBlur(out, (k, k), sigma)
    if rng.random() < 0.34:
        factor = rng.uniform(0.45, 0.82)
        small_w = max(32, int(round(out.shape[1] * factor)))
        small_h = max(32, int(round(out.shape[0] * factor)))
        out = cv2.resize(out, (small_w, small_h), interpolation=cv2.INTER_AREA)
        out = cv2.resize(out, (crop.shape[1], crop.shape[0]), interpolation=cv2.INTER_LINEAR)
    nrng = np.random.default_rng(rng.randrange(1 << 30))
    sigma = rng.uniform(0.0, 7.5)
    if sigma > 0.2:
        noise = nrng.normal(0.0, sigma, out.shape).astype(np.float32)
        if rng.random() < 0.55:
            chroma = nrng.normal(0.0, sigma * 0.45, out.shape).astype(np.float32)
            noise = noise * 0.75 + chroma
        out = np.clip(out.astype(np.float32) + noise, 0, 255).astype(np.uint8)
    if rng.random() < 0.55:
        quality = int(rng.uniform(52, 94))
        ok, enc = cv2.imencode(".jpg", cv2.cvtColor(out, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, quality])
        if ok:
            dec = cv2.imdecode(enc, cv2.IMREAD_COLOR)
            if dec is not None:
                out = cv2.cvtColor(dec, cv2.COLOR_BGR2RGB)
    out[neutral] = 128
    grey3 = cv2.cvtColor(out, cv2.COLOR_RGB2GRAY)[:, :, None]
    return np.repeat(grey3, 3, axis=2)


def perturb_shape_mask(mask: np.ndarray, rng: random.Random) -> np.ndarray:
    if rng.random() >= 0.45:
        return mask
    kernel_size = 3 if rng.random() < 0.75 else 5
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kernel_size, kernel_size))
    out = mask.astype(np.uint8)
    if rng.random() < 0.55:
        out = cv2.erode(out, kernel, iterations=1)
    else:
        out = cv2.dilate(out, kernel, iterations=1)
    if rng.random() < 0.25:
        dx = rng.choice([-1, 1])
        dy = rng.choice([-1, 1])
        shifted = np.zeros_like(out)
        xs0, xs1 = max(0, dx), min(out.shape[1], out.shape[1] + dx)
        ys0, ys1 = max(0, dy), min(out.shape[0], out.shape[0] + dy)
        x0, x1 = max(0, -dx), min(out.shape[1], out.shape[1] - dx)
        y0, y1 = max(0, -dy), min(out.shape[0], out.shape[0] - dy)
        shifted[ys0:ys1, xs0:xs1] = out[y0:y1, x0:x1]
        out = shifted
    return out.astype(bool)


class SampleWriter:
    def __init__(self, embedder: DinoEmbedder, batch_size: int = 64) -> None:
        self.embedder = embedder
        self.batch_size = batch_size
        self.crops: list[np.ndarray] = []
        self.pending: list[dict[str, Any]] = []
        self.rows: list[dict[str, Any]] = []

    def add(self, crop: np.ndarray, geom: dict[str, float], **meta: Any) -> None:
        self.crops.append(crop)
        self.pending.append(meta | {"geom": geom})
        if len(self.crops) >= self.batch_size:
            self.flush()

    def flush(self) -> None:
        if not self.crops:
            return
        emb = self.embedder.embed(self.crops, batch_size=self.batch_size)
        for row, vec in zip(self.pending, emb):
            row["embedding"] = vec
            self.rows.append(row)
        self.crops = []
        self.pending = []

    def finish(self) -> list[dict[str, Any]]:
        self.flush()
        return self.rows


def split_refs(rows: list[dict[str, Any]], rng: random.Random) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    rows = list(rows)
    rng.shuffle(rows)
    cut = max(1, int(len(rows) * 0.85))
    return rows[:cut], rows[cut:]


def scan_scene_candidates(data_root: Path, setname: str, parts: dict[str, dict[str, Any]], tag: str = "") -> list[dict[str, Any]]:
    base = data_root / setname
    catalogue = head_catalogue(parts)
    rows: list[dict[str, Any]] = []
    for meta_path in sorted((base / "meta").glob("*.json")):
        stem = meta_path.stem
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        for inst in meta.get("instances", []):
            label = instance_label(inst, catalogue)
            if label is None:
                continue
            rows.append(
                {
                    "set": setname,
                    "stem": stem,
                    "img": base / "img" / f"{stem}.jpg",
                    "instmap": base / "inst" / f"{stem}.png",
                    "meta": meta,
                    "inst": inst,
                    "label": label,
                    "group": f"{tag}{setname}/{stem}",
                }
            )
    return rows


def scan_real_public(max_other: int) -> list[dict[str, Any]]:
    """Train side of the Gdańsk single-brick photos (eval/real_public.py SPLIT.json)."""
    from eval.real_public import DATA, load_split

    rows = []
    for path, cls, group in load_split("train", max_other):
        label = cls if (cls != "other" and (CLASSES is None or cls in CLASSES)) else OTHER
        rows.append({"img": DATA / "images" / path, "label": label, "true_part": cls, "group": f"real/{group}"})
    return rows


def embed_real_rows(rows: list[dict[str, Any]], writer: SampleWriter, split: str) -> None:
    from eval.real_public import DATA, cached_brick_mask

    rng = random.Random(SEED + (20 if split == "train" else 21))
    for row in rows:
        try:
            image = np.asarray(Image.open(row["img"]).convert("RGB"))
            mask = cached_brick_mask(Path(row["img"]).relative_to(DATA / "images").as_posix(), image)
            crop, geom = prepare_crop(image, mask, None)
        except Exception:
            continue
        if split == "train":
            crop = augment_shape_crop(crop, rng)
        writer.add(crop, geom, label=row["label"], source="real", split=split, group=row["group"], area=float(mask.sum()), true_part=row["true_part"], subset="real-public", colour_feature=None, colour_true=-1)


def split_scene_rows(rows: list[dict[str, Any]], rng: random.Random, max_train: int, max_val: int) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    groups = sorted({r["group"] for r in rows})
    rng.shuffle(groups)
    val_groups = set(groups[: max(1, int(len(groups) * 0.15))])
    train = [r for r in rows if r["group"] not in val_groups]
    val = [r for r in rows if r["group"] in val_groups]

    def cap(xs: list[dict[str, Any]], n: int) -> list[dict[str, Any]]:
        xs = list(xs)
        rng.shuffle(xs)
        other_n = int(n * OTHER_SHARE)
        others = [x for x in xs if x["label"] == OTHER][:other_n]
        cats = [x for x in xs if x["label"] != OTHER][: n - len(others)]
        return cats + others

    return cap(train, max_train), cap(val, max_val)


def embed_refs(data_root: Path, rows: list[dict[str, Any]], writer: SampleWriter, split: str) -> None:
    refs_root = data_root / "refs"
    ref_aug_rng = random.Random(SEED + (0 if split == "train" else 1))
    for row in rows:
        file = row["file"]
        path = Path(file)
        if not path.is_absolute():
            path = refs_root / file
        try:
            rgba = np.asarray(Image.open(path).convert("RGBA"))
            crop, geom = prepare_reference_crop(rgba)
        except Exception:
            continue
        if split == "train":
            crop = augment_shape_crop(crop, ref_aug_rng)
        part = str(row.get("part", OTHER))
        colour_feature = None
        writer.add(crop, geom, label=part, source="refs", split=split, group=f"refs/{file}", area=float(np.sum(np.asarray(rgba)[:, :, 3] > 20)), true_part=part, subset="refs", colour_feature=colour_feature, colour_true=int(row.get("colour", -1)))


def embed_scene_rows(rows: list[dict[str, Any]], writer: SampleWriter, split: str) -> None:
    scene_aug_rng = random.Random(SEED + (10 if split == "train" else 11))
    by_group: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        by_group[row["group"]].append(row)
    for group, items in sorted(by_group.items()):
        first = items[0]
        try:
            image = np.asarray(Image.open(first["img"]).convert("RGB"))
            idmap = id_map_array(first["instmap"])
            gains = white_balance_gains(image, idmap > 0)
            colour_context = scene_colour_context(image, idmap > 0, gains)
        except Exception:
            continue
        for row in items:
            inst = row["inst"]
            iid = int(inst["id"])
            mask = idmap == iid
            if not np.any(mask):
                continue
            bbox = inst.get("bbox")
            shape_mask = perturb_shape_mask(mask, scene_aug_rng) if split == "train" else mask
            if not np.any(shape_mask):
                continue
            try:
                crop, geom = prepare_crop(image, shape_mask, None)
                if split == "train":
                    crop = augment_shape_crop(crop, scene_aug_rng)
            except Exception:
                continue
            area = float(mask.sum())
            writer.add(
                crop,
                geom,
                label=row["label"],
                source="scene",
                split=split,
                group=group,
                area=area,
                true_part=str(inst.get("part", OTHER)),
                subset=row["set"],
                colour_feature=scene_colour_feature(image, mask, bbox, gains, colour_context),
                colour_true=int(inst.get("colour", -1)),
            )


def collect_embeddings(root: Path, data_root: Path, backbone: str, max_train_per_set: int, max_val_per_set: int, device: str | None = None, setnames: list[str] | None = None, extra_roots: list[str] | None = None, real_public_other: int = -1, max_other_refs: int = 0) -> tuple[list[dict[str, Any]], float]:
    start = time.perf_counter()
    rng = random.Random(SEED)
    parts = load_parts(root)
    refs_index = data_root / "refs" / "index.jsonl"
    if not refs_index.exists():
        raise FileNotFoundError(f"missing {refs_index}; wait for the refs dataset marker")
    ref_rows = read_index(refs_index)
    # Normalize non-catalogue reference labels to `other`.
    head_cat = head_catalogue(parts)
    for row in ref_rows:
        part = str(row.get("part", OTHER))
        if part not in head_cat:
            row["part"] = OTHER
    if max_other_refs:
        others = [r for r in ref_rows if r["part"] == OTHER]
        random.Random(SEED + 5).shuffle(others)
        keep = {id(r) for r in others[:max_other_refs]}
        ref_rows = [r for r in ref_rows if r["part"] != OTHER or id(r) in keep]
    ref_train, ref_val = split_refs(ref_rows, rng)
    embedder = DinoEmbedder(backbone, device=device)
    writer = SampleWriter(embedder, batch_size=64)
    embed_refs(data_root, ref_train, writer, "train")
    embed_refs(data_root, ref_val, writer, "val")
    roots = [(data_root, "")] + [(Path(r), Path(r).name + ":") for r in (extra_roots or [])]
    for root_dir, tag in roots:
        for setname in (setnames or TRAIN_SETS):
            scanned = scan_scene_candidates(root_dir, setname, parts, tag)
            if not scanned:
                raise FileNotFoundError(f"no usable scene instances for {root_dir}/{setname}")
            train_rows, val_rows = split_scene_rows(scanned, rng, max_train_per_set, max_val_per_set)
            print(f"[train] {root_dir}/{setname}: {len(train_rows)} train / {len(val_rows)} val crops", flush=True)
            embed_scene_rows(train_rows, writer, "train")
            embed_scene_rows(val_rows, writer, "val")
    if real_public_other >= 0:
        real = scan_real_public(real_public_other)
        groups = sorted({r["group"] for r in real})
        random.Random(SEED + 9).shuffle(groups)
        val_groups = set(groups[: max(1, int(len(groups) * 0.15))])
        rtrain = [r for r in real if r["group"] not in val_groups]
        rval = [r for r in real if r["group"] in val_groups]
        print(f"[train] real-public: {len(rtrain)} train / {len(rval)} val photos", flush=True)
        embed_real_rows(rtrain, writer, "train")
        embed_real_rows(rval, writer, "val")
    rows = writer.finish()
    return rows, time.perf_counter() - start


def arrays(rows: list[dict[str, Any]], split: str | None = None) -> tuple[np.ndarray, np.ndarray, np.ndarray, list[dict[str, Any]]]:
    sel = [r for r in rows if split is None or r["split"] == split]
    x = np.stack([r["embedding"] for r in sel]).astype(np.float32)
    g = np.stack([geom_vector(r["geom"]) for r in sel]).astype(np.float32)
    y = np.array([r["label"] for r in sel], dtype=object)
    return x, g, y, sel


def prototypes_from(x: np.ndarray, y: np.ndarray, labels: list[str]) -> np.ndarray:
    protos = []
    for label in labels:
        rows = x[y == label]
        if len(rows):
            p = rows.mean(axis=0)
            n = np.linalg.norm(p)
            p = p / max(n, 1e-8)
        else:
            p = np.zeros(x.shape[1], dtype=np.float32)
        protos.append(p.astype(np.float32))
    return np.stack(protos)


def prototype_probs(x: np.ndarray, protos: np.ndarray, temperature: float) -> np.ndarray:
    sims = (x @ protos.T) / temperature
    sims -= sims.max(axis=1, keepdims=True)
    p = np.exp(sims)
    p /= p.sum(axis=1, keepdims=True)
    return p.astype(np.float32)


def knn_probs(x: np.ndarray, train_x: np.ndarray, train_y: np.ndarray, labels: list[str], k: int, temperature: float) -> np.ndarray:
    """Cosine kNN class probabilities over individual training embeddings."""
    sims = x @ train_x.T
    out = np.zeros((len(x), len(labels)), dtype=np.float32)
    label_index = {c: i for i, c in enumerate(labels)}
    train_idx = np.array([label_index[str(v)] for v in train_y], dtype=np.int32)
    kk = min(k, train_x.shape[0])
    for i in range(len(x)):
        inds = np.argpartition(-sims[i], kk - 1)[:kk]
        inds = inds[np.argsort(sims[i][inds])[::-1]]
        weights = np.exp(sims[i][inds] / max(temperature, 1e-4))
        denom = float(weights.sum())
        for li, w in zip(train_idx[inds], weights):
            out[i, li] += float(w) / max(denom, 1e-8)
    return out


def topk_correct(probs: np.ndarray, labels: list[str], y: np.ndarray, k: int) -> float:
    order = np.argsort(probs, axis=1)[:, ::-1][:, :k]
    hits = 0
    for i, inds in enumerate(order):
        if y[i] in [labels[int(j)] for j in inds]:
            hits += 1
    return hits / max(1, len(y))


def train_torch_head(x: np.ndarray, y: np.ndarray, labels: list[str], xval: np.ndarray, yval: np.ndarray, seed: int = SEED) -> tuple[NumpyMLP, dict[str, float]]:
    torch.manual_seed(seed)
    random.seed(seed)
    np.random.seed(seed)
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    class_to_i = {c: i for i, c in enumerate(labels)}
    yi = torch.tensor([class_to_i[str(v)] for v in y], dtype=torch.long, device=device)
    xt = torch.tensor(x, dtype=torch.float32, device=device)
    xv = torch.tensor(xval, dtype=torch.float32, device=device)
    yv = torch.tensor([class_to_i[str(v)] for v in yval], dtype=torch.long, device=device)
    hidden = 256
    model = torch.nn.Sequential(
        torch.nn.Linear(x.shape[1], hidden),
        torch.nn.ReLU(),
        torch.nn.Dropout(0.08),
        torch.nn.Linear(hidden, len(labels)),
    ).to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=2.5e-3, weight_decay=1e-4)
    lossfn = torch.nn.CrossEntropyLoss(label_smoothing=0.02)
    best_acc = -1.0
    best_state = None
    epochs = 90
    batch = 768
    for epoch in range(epochs):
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
        model.eval()
        with torch.no_grad():
            pred = model(xv).argmax(dim=1)
            acc = float((pred == yv).float().mean().cpu())
        if acc > best_acc:
            best_acc = acc
            best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
    if best_state is None:
        best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
    w1 = best_state["0.weight"].numpy().T
    b1 = best_state["0.bias"].numpy()
    w2 = best_state["3.weight"].numpy().T
    b2 = best_state["3.bias"].numpy()
    return NumpyMLP(w1, b1, w2, b2, labels), {"val_acc": best_acc, "epochs": epochs, "final_loss": total_loss / max(1, len(xt))}


def simple_scale_vote(rows: list[dict[str, Any]], probs: np.ndarray, labels: list[str], parts: dict[str, dict[str, Any]], tolerance: float, strength: float) -> np.ndarray:
    """Apply photo-level scale re-ranking to validation rows; returns predicted labels."""
    result = np.array([labels[i] for i in probs.argmax(axis=1)], dtype=object)
    by_group: dict[str, list[int]] = defaultdict(list)
    for i, row in enumerate(rows):
        if row["source"] == "scene":
            by_group[row["group"]].append(i)
    catset = set(parts)
    for group, inds in by_group.items():
        votes = []
        for i in inds:
            pid = str(result[i])
            if pid in catset and probs[i].max() >= 0.35:
                cells = max(1, len(parts[pid].get("cells", [])))
                votes.append(np.sqrt(max(1.0, rows[i]["area"]) / cells))
        if len(votes) < 4:
            continue
        scale = float(np.median(votes))
        for i in inds:
            scores = probs[i].copy()
            for li, pid in enumerate(labels):
                if pid not in catset:
                    continue
                cells = max(1, len(parts[pid].get("cells", [])))
                cand_scale = np.sqrt(max(1.0, rows[i]["area"]) / cells)
                dis = abs(np.log(max(cand_scale, 1e-3) / scale))
                scores[li] *= np.exp(-strength * max(0.0, dis - tolerance))
            result[i] = labels[int(scores.argmax())]
    return result


def measure_size_voting(rows: list[dict[str, Any]], probs: np.ndarray, labels: list[str], y: np.ndarray, parts: dict[str, dict[str, Any]]) -> dict[str, Any]:
    scene = np.array([r["source"] == "scene" for r in rows], dtype=bool)
    if not np.any(scene):
        return {"enabled": False, "reason": "no scene validation rows"}
    base_pred = np.array([labels[i] for i in probs.argmax(axis=1)], dtype=object)
    base_acc = float(np.mean(base_pred[scene] == y[scene]))
    best = {"acc": base_acc, "tolerance": 0.24, "strength": 1.6}
    for tol in (0.15, 0.24, 0.35):
        for strength in (1.0, 1.6, 2.4):
            pred = simple_scale_vote(rows, probs, labels, parts, tol, strength)
            acc = float(np.mean(pred[scene] == y[scene]))
            if acc > best["acc"]:
                best = {"acc": acc, "tolerance": tol, "strength": strength}
    return {
        "enabled": bool(best["acc"] > base_acc + 0.001),
        "base_acc": base_acc,
        "best_acc": best["acc"],
        "log_tolerance": best["tolerance"],
        "strength": best["strength"],
        "min_votes": 4,
        "vote_min_prob": 0.35,
    }


def threshold_metrics(probs: np.ndarray, labels: list[str], y: np.ndarray, subsets: np.ndarray, reject: float, probu: float, marginu: float) -> dict[str, float]:
    order = np.argsort(probs, axis=1)[:, ::-1]
    other_i = labels.index(OTHER)
    cat_mask_labels = np.array([x != OTHER for x in labels])
    out = {"n": len(y), "uncertain": 0, "other": 0, "confident": 0, "confident_correct": 0, "catalogue_total": int(np.sum(y != OTHER))}
    subset_stats: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    for i in range(len(y)):
        top = int(order[i, 0]); second = float(probs[i, order[i, 1]])
        topprob = float(probs[i, top])
        cat_probs = probs[i] * cat_mask_labels
        bestcat_i = int(cat_probs.argmax())
        bestcat = float(cat_probs[bestcat_i])
        otherprob = float(probs[i, other_i])
        cat_order = np.argsort(cat_probs)[::-1]
        second_cat = float(cat_probs[cat_order[1]]) if len(cat_order) > 1 else 0.0
        rejected = otherprob >= bestcat or bestcat < reject
        uncertain = rejected or bestcat < probu or (bestcat - second_cat) < marginu
        pred = OTHER if rejected else labels[bestcat_i]
        if not rejected and labels[bestcat_i] == OTHER:
            pred = OTHER
            uncertain = True
        if pred == OTHER:
            out["other"] += 1
        if uncertain:
            out["uncertain"] += 1
        confident = (not uncertain) and pred != OTHER
        if confident:
            correct = int(pred == y[i])
            out["confident"] += 1
            out["confident_correct"] += correct
            subset_stats[str(subsets[i])][0] += correct
            subset_stats[str(subsets[i])][1] += 1
    out["confident_precision"] = out["confident_correct"] / max(1, out["confident"])
    out["confident_recall"] = out["confident_correct"] / max(1, out["catalogue_total"])
    for ss, (corr, total) in list(subset_stats.items()):
        out[f"{ss}_precision"] = corr / max(1, total)
    return out


def tune_thresholds(probs: np.ndarray, labels: list[str], y: np.ndarray, rows: list[dict[str, Any]]) -> dict[str, Any]:
    subsets = np.array([r.get("subset", "refs") for r in rows], dtype=object)
    best = None
    for reject in (0.10, 0.16, 0.22, 0.30, 0.40):
        for probu in (0.30, 0.40, 0.50, 0.60, 0.72, 0.82, 0.84, 0.86, 0.88, 0.90):
            for marginu in (0.04, 0.08, 0.12, 0.18, 0.26):
                m = threshold_metrics(probs, labels, y, subsets, reject, probu, marginu)
                crowded_key = "train-crowded_precision"
                spread_key = "train-spread_precision"
                meets = m.get(spread_key, 0) >= 0.90 and m.get(crowded_key, 0) >= 0.85
                # Feasible configurations first, then high confident recall; otherwise fall
                # back to the highest weighted precision with a coverage tie-break.
                score = (1 if meets else 0, m["confident_recall"], m["confident_precision"])
                fallback = (m.get(spread_key, 0) + m.get(crowded_key, 0)) / 2 + 0.1 * m["confident_recall"]
                row = {"reject_catalog_below": reject, "uncertain_prob_below": probu, "uncertain_margin_below": marginu, "metrics": m, "meets_targets": meets, "score": score, "fallback": fallback}
                if best is None or (row["score"], row["fallback"]) > (best["score"], best["fallback"]):
                    best = row
    assert best is not None
    return {
        "reject_catalog_below": best["reject_catalog_below"],
        "other_wins_margin": 0.0,
        "uncertain_prob_below": best["uncertain_prob_below"],
        "uncertain_margin_below": best["uncertain_margin_below"],
        "uncertain_scale_disagreement": 0.42,
        "ambiguity_confident_prob": 0.82,
        "validation": best["metrics"],
        "meets_targets": best["meets_targets"],
    }


def evaluate_probs(name: str, probs: np.ndarray, labels: list[str], yval: np.ndarray, val_rows: list[dict[str, Any]], parts: dict[str, dict[str, Any]]) -> dict[str, Any]:
    top1 = topk_correct(probs, labels, yval, 1)
    top3 = topk_correct(probs, labels, yval, 3)
    size = measure_size_voting(val_rows, probs, labels, yval, parts)
    thresholds = tune_thresholds(probs, labels, yval, val_rows)
    order = np.argsort(probs, axis=1)[:, ::-1]
    pred1 = np.array([labels[int(x)] for x in order[:, 0]], dtype=object)
    pred3 = [[labels[int(i)] for i in row[:3]] for row in order]
    by_subset: dict[str, Any] = {}
    for subset in sorted({str(r.get("subset", "refs")) for r in val_rows}):
        idx = np.array([str(r.get("subset", "refs")) == subset for r in val_rows], dtype=bool)
        by_subset[subset] = {
            "n": int(idx.sum()),
            "top1": float(np.mean(pred1[idx] == yval[idx])),
            "top3": float(np.mean([yval[i] in pred3[i] for i in np.nonzero(idx)[0]])),
        }
    confusion: Counter[tuple[str, str]] = Counter()
    for truth, guess in zip(yval, pred1):
        if truth != guess:
            confusion[(str(truth), str(guess))] += 1
    return {
        "name": name,
        "top1": top1,
        "top3": top3,
        "by_subset": by_subset,
        "size_voting": size,
        "thresholds": thresholds,
        "confusions": [{"true": a, "predicted": b, "count": c} for (a, b), c in confusion.most_common(15)],
    }


def collect_colour_rows(data_root: Path, parts: dict[str, dict[str, Any]], limit_per_set: int = 300) -> list[dict[str, Any]]:
    """Collect a wider train-only colour sample than the shape embedding cap allows."""
    rng = random.Random(SEED + 77)
    rows: list[dict[str, Any]] = []
    for setname in TRAIN_SETS:
        base = data_root / setname
        metas = sorted((base / "meta").glob("*.json"))
        rng.shuffle(metas)
        for meta_path in metas[:limit_per_set]:
            stem = meta_path.stem
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
                image = np.asarray(Image.open(base / "img" / f"{stem}.jpg").convert("RGB"))
                idmap = id_map_array(base / "inst" / f"{stem}.png")
            except Exception:
                continue
            gains = white_balance_gains(image, idmap > 0)
            context = scene_colour_context(image, idmap > 0, gains)
            group = f"{setname}/{stem}"
            for inst in meta.get("instances", []):
                raw = str(inst.get("part", ""))
                if raw not in parts or float(inst.get("visible_frac", 0.0)) < 0.6:
                    continue
                mask = idmap == int(inst["id"])
                feat = scene_colour_feature(image, mask, inst.get("bbox"), gains, context)
                if feat is None:
                    continue
                rows.append({"colour_feature": feat, "colour_true": int(inst.get("colour", -1)), "group": group, "source": "scene", "subset": setname})
    groups = sorted({r["group"] for r in rows})
    rng.shuffle(groups)
    val_groups = set(groups[: max(1, int(len(groups) * 0.15))])
    for row in rows:
        row["split"] = "val" if row["group"] in val_groups else "train"
        row["label"] = "colour-only"
    return rows


def train_colour_model(rows: list[dict[str, Any]]) -> dict[str, Any] | None:
    usable = [r for r in rows if r.get("colour_feature") is not None and int(r.get("colour_true", -1)) >= 0 and r.get("label") != OTHER]
    train = [r for r in usable if r["split"] == "train"]
    val = [r for r in usable if r["split"] == "val"]
    if len(train) < 100 or len(val) < 20:
        return None
    xtr_base = np.stack([r["colour_feature"] for r in train]).astype(np.float32)
    ytr_base = np.array([int(r["colour_true"]) for r in train], dtype=np.int32)
    xva = np.stack([r["colour_feature"] for r in val]).astype(np.float32)
    yva = np.array([int(r["colour_true"]) for r in val], dtype=np.int32)
    # Broaden exposure robustness without using held-out data: scene luminance
    # statistics are shifted together with the object luminance.
    l_deltas = [-18.0, -9.0, 0.0, 9.0, 18.0]
    wc_deltas = [-1.25, 0.0, 1.25]
    x_parts = []
    y_parts = []
    for dl in l_deltas:
        for wc in wc_deltas:
            xa = xtr_base.copy()
            xa[:, 0] += dl
            if xa.shape[1] >= 11:
                xa[:, 3] += dl
                xa[:, 4] += dl
                xa[:, 6:11] += dl
            elif xa.shape[1] >= 8:
                xa[:, 3:8] += dl
            xa[:, 1] += 6.0 * wc
            xa[:, 2] += 10.0 * wc
            if xa.shape[1] >= 13:
                xa[:, 11] += 6.0 * wc
                xa[:, 12] += 10.0 * wc
            x_parts.append(xa)
            y_parts.append(ytr_base)
    xtr = np.concatenate(x_parts, axis=0)
    ytr = np.concatenate(y_parts, axis=0)
    clf = make_pipeline(
        StandardScaler(),
        LogisticRegression(max_iter=1200, C=2.0),
    )
    clf.fit(xtr, ytr)
    pred = clf.predict(xva)
    acc = float(np.mean(pred == yva))
    scene_mask = np.array([r["source"] == "scene" for r in val], dtype=bool)
    scene_acc = float(np.mean(pred[scene_mask] == yva[scene_mask])) if np.any(scene_mask) else 0.0
    confusion: Counter[tuple[int, int]] = Counter()
    for truth, guess in zip(yva, pred):
        if truth != guess:
            confusion[(int(truth), int(guess))] += 1
    return {
        "model": {"model": clf, "feature": "lab_lum_piecechroma_v4", "l_deltas": l_deltas, "wc_deltas": wc_deltas},
        "accuracy": acc,
        "scene_accuracy": scene_acc,
        "train_rows": len(train),
        "val_rows": len(val),
        "confusions": [{"true": a, "predicted": b, "count": c} for (a, b), c in confusion.most_common(15)],
    }


def train_backbone(root: Path, backbone: str, args: argparse.Namespace) -> dict[str, Any]:
    rows, collect_s = collect_embeddings(root, Path(args.data_root), backbone, args.max_train_per_set, args.max_val_per_set, device=args.device, setnames=args.sets, extra_roots=args.extra_data_roots, real_public_other=args.real_public_other, max_other_refs=args.max_other_refs)
    parts = load_parts(root)
    labels = [p for p in parts if p in head_catalogue(parts)] + [OTHER]
    xtr, gtr, ytr, train_rows = arrays(rows, "train")
    xva, gva, yva, val_rows = arrays(rows, "val")
    geom_mean = gtr.mean(axis=0)
    geom_scale = gtr.std(axis=0) + 1e-6
    gtrn = (gtr - geom_mean) / geom_scale
    gvan = (gva - geom_mean) / geom_scale
    xh_tr = np.concatenate([xtr, gtrn], axis=1).astype(np.float32)
    xh_va = np.concatenate([xva, gvan], axis=1).astype(np.float32)

    timings: dict[str, float] = {"collect_embeddings_s": collect_s}
    t = time.perf_counter()
    protos = prototypes_from(xtr, ytr, labels)
    # Small temperature selection on validation.
    temp_results = []
    for temp in (0.04, 0.06, 0.08, 0.12):
        p = prototype_probs(xva, protos, temp)
        temp_results.append((topk_correct(p, labels, yva, 1), temp))
    temp_acc, temperature = max(temp_results)
    proto_val = prototype_probs(xva, protos, temperature)
    proto_eval = evaluate_probs("prototype", proto_val, labels, yva, val_rows, parts)
    timings["prototype_s"] = time.perf_counter() - t

    t = time.perf_counter()
    knn_results = []
    for kk in (1, 5, 15):
        for ktemp in (0.04, 0.08):
            kv = knn_probs(xva, xtr, ytr, labels, kk, ktemp)
            knn_results.append((topk_correct(kv, labels, yva, 1), kk, ktemp, kv))
    knn_acc, knn_k, knn_temperature, knn_val = max(knn_results, key=lambda r: r[0])
    knn_eval = evaluate_probs("knn", knn_val, labels, yva, val_rows, parts)
    knn_eval["k"] = knn_k
    knn_eval["temperature"] = knn_temperature
    timings["knn_s"] = time.perf_counter() - t

    t = time.perf_counter()
    head, head_train_info = train_torch_head(xh_tr, ytr, labels, xh_va, yva)
    head_val = head.predict_proba(xh_va)
    # predict_proba columns follow labels because classes_ was supplied in that order.
    head_eval = evaluate_probs("head", head_val, labels, yva, val_rows, parts)
    timings["head_s"] = time.perf_counter() - t

    colour_info = train_colour_model(collect_colour_rows(Path(args.data_root), parts))

    return {
        "backbone": backbone,
        "labels": labels,
        "rows": len(rows),
        "train_rows": len(train_rows),
        "val_rows": len(val_rows),
        "geom_mean": geom_mean.tolist(),
        "geom_scale": geom_scale.tolist(),
        "prototypes": protos,
        "prototype_temperature": temperature,
        "train_embeddings": xtr,
        "train_embedding_labels": ytr,
        "knn_eval": knn_eval,
        "knn_k": knn_k,
        "knn_temperature": knn_temperature,
        "head": head,
        "head_train_info": head_train_info,
        "colour_info": colour_info,
        "prototype_eval": proto_eval,
        "head_eval": head_eval,
        "timings": timings,
        "classes": sorted(CLASSES) if CLASSES is not None else None,
        "data_sources": {
            "refs": str(Path(args.data_root) / "refs") + (f" (other capped at {args.max_other_refs})" if args.max_other_refs else ""),
            "scenes": [f"{r}/{s}" for r in [args.data_root] + list(args.extra_data_roots or []) for s in args.sets],
            "max_train_per_set": args.max_train_per_set,
            "max_val_per_set": args.max_val_per_set,
            "other_share": args.other_share,
            "real_public": None if args.real_public_other < 0 else f"data/real-public SPLIT.json train side: all target-class photos + {args.real_public_other} random other photos; masks by eval/real_public.py brick_mask",
            "rows": {src: int(sum(1 for r in rows if r["source"] == src)) for src in ("refs", "scene", "real")},
        },
    }


def save_artifacts(result: dict[str, Any], classifier: str, outdir: Path) -> None:
    outdir.mkdir(parents=True, exist_ok=True)
    np.savez(outdir / "prototypes.npz", prototypes=result["prototypes"], labels=np.array(result["labels"], dtype=str))
    np.savez_compressed(
        outdir / "knn.npz",
        embeddings=result["train_embeddings"].astype(np.float16),
        labels=np.array(result["train_embedding_labels"], dtype=str),
    )
    with (outdir / "head.pkl").open("wb") as f:
        pickle.dump(result["head"], f)
    if result.get("colour_info") is not None:
        with (outdir / "colour.pkl").open("wb") as f:
            pickle.dump(result["colour_info"]["model"], f)
    eval_key = {"prototype": "prototype_eval", "knn": "knn_eval", "head": "head_eval"}[classifier]
    metrics = {
        "backbone": result["backbone"],
        "classifier": classifier,
        "rows": result["rows"],
        "train_rows": result["train_rows"],
        "val_rows": result["val_rows"],
        "prototype_eval": result["prototype_eval"],
        "knn_eval": result["knn_eval"],
        "head_eval": result["head_eval"],
        "head_train_info": result["head_train_info"],
        "colour": {k: v for k, v in (result.get("colour_info") or {}).items() if k != "model"},
        "timings": result["timings"],
    }
    config = {
        "version": 2,
        "backbone": result["backbone"],
        "classifier": classifier,
        "labels": result["labels"],
        "prototype_temperature": result["prototype_temperature"],
        "knn_k": result["knn_k"],
        "knn_temperature": result["knn_temperature"],
        "geom_mean": result["geom_mean"],
        "geom_scale": result["geom_scale"],
        "batch_size": 64,
        "thresholds": result[eval_key]["thresholds"],
        "size_voting": result[eval_key]["size_voting"],
        "classes": result.get("classes"),
        "data_sources": result.get("data_sources"),
        "geometry_gate": {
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
        },
    }
    (outdir / "config.json").write_text(json.dumps(config, indent=2), encoding="utf-8")
    (outdir / "training-metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")


def export_artifacts(result: dict[str, Any], classifier: str, source: Path, dest: Path) -> None:
    """Copy the small runtime artefacts into the repo so a fresh clone can run without retraining."""
    dest.mkdir(parents=True, exist_ok=True)
    same_dir = source.resolve() == dest.resolve()
    if not same_dir:
        for old in dest.glob("*"):
            if old.is_file():
                old.unlink()
    for name in ("config.json", "training-metrics.json", "training-summary.json"):
        src = source / name
        if src.exists() and not same_dir:
            shutil.copy2(src, dest / name)
    # Prototypes are small and useful for inspection/fallback.
    proto_src = source / "prototypes.npz"
    if proto_src.exists():
        z = np.load(proto_src)
        np.savez_compressed(dest / "prototypes.npz", prototypes=z["prototypes"].astype(np.float16), labels=z["labels"])
    if not same_dir and classifier == "head" and (source / "head.pkl").exists():
        shutil.copy2(source / "head.pkl", dest / "head.pkl")
    if not same_dir and classifier == "knn" and (source / "knn.npz").exists():
        shutil.copy2(source / "knn.npz", dest / "knn.npz")
    if not same_dir and (source / "colour.pkl").exists():
        shutil.copy2(source / "colour.pkl", dest / "colour.pkl")
    colour_info = result.get("colour_info") or {}
    metadata = {
        "format": 1,
        "created_by": "uv run python -m api.train",
        "backbone": result["backbone"],
        "classifier": classifier,
        "colour_model": {
            "feature": (colour_info.get("model") or {}).get("feature"),
            "validation_accuracy": colour_info.get("accuracy"),
            "validation_rows": colour_info.get("val_rows"),
            "train_rows": colour_info.get("train_rows"),
        },
        "note": "Runtime artefact set; SAM2.1 and DINOv2 backbone weights are downloaded into weights/hf on first use. Shape recognition is grayscale/colour-free; colour model uses train-only luminance/chromaticity stress augmentation.",
    }
    (dest / "artifact-metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--backbone", default="facebook/dinov2-base")
    parser.add_argument("--data-root", default="data/synth")
    parser.add_argument("--compare-base", action=argparse.BooleanOptionalAction, default=False)
    parser.add_argument("--max-train-per-set", type=int, default=8000)
    parser.add_argument("--max-val-per-set", type=int, default=1600)
    parser.add_argument("--out", default="weights/shape")
    parser.add_argument("--device", default=None)
    parser.add_argument("--sets", nargs="+", default=list(TRAIN_SETS))
    parser.add_argument("--classes", default=None, help="JSON file with a 'classes' list; other catalogue parts become 'other'")
    parser.add_argument("--extra-data-roots", nargs="*", default=[], help="more scene roots with the same --sets (e.g. data/synth-bl)")
    parser.add_argument("--real-public-other", type=int, default=-1, help="add Gdańsk train photos with this many 'other' photos (-1 = off)")
    parser.add_argument("--max-other-refs", type=int, default=0, help="cap 'other' reference crops (0 = all)")
    parser.add_argument("--other-share", type=float, default=0.28, help="share of 'other' scene crops per set")
    parser.add_argument("--export", action=argparse.BooleanOptionalAction, default=True, help="copy runtime artefacts to api/artifacts")
    args = parser.parse_args()
    global CLASSES, OTHER_SHARE
    OTHER_SHARE = args.other_share
    if args.classes:
        CLASSES = set(json.loads(Path(args.classes).read_text(encoding="utf-8"))["classes"])
    root = Path(".").resolve()
    overall = time.perf_counter()
    results: dict[str, Any] = {}
    backbones = [args.backbone]
    if args.compare_base and args.backbone != "facebook/dinov2-base":
        backbones.append("facebook/dinov2-base")
    for backbone in backbones:
        print(f"[train] collecting/training {backbone}", flush=True)
        results[backbone] = train_backbone(root, backbone, args)
        print(
            f"[train] {backbone}: proto top1={results[backbone]['prototype_eval']['top1']:.4f}, "
            f"head top1={results[backbone]['head_eval']['top1']:.4f}",
            flush=True,
        )
    best = None
    best_key = None
    for backbone, res in results.items():
        for classifier, eval_key in (("prototype", "prototype_eval"), ("knn", "knn_eval"), ("head", "head_eval")):
            ev = res[eval_key]
            thm = ev["thresholds"].get("validation", {})
            # Prefer configurations meeting precision targets, then confident recall/top1.
            key = (
                bool(ev["thresholds"].get("meets_targets")),
                thm.get("confident_recall", 0.0),
                ev["top1"],
                ev["top3"],
            )
            if best_key is None or key > best_key:
                best_key = key
                best = (backbone, classifier, res)
    assert best is not None
    backbone, classifier, res = best
    save_artifacts(res, classifier, Path(args.out))
    total = time.perf_counter() - overall
    summary = {
        "chosen_backbone": backbone,
        "chosen_classifier": classifier,
        "total_training_s": total,
        "weights": str(Path(args.out)),
        "backbones": {
            bb: {
                "rows": r["rows"],
                "prototype_top1": r["prototype_eval"]["top1"],
                "prototype_top3": r["prototype_eval"]["top3"],
                "knn_top1": r["knn_eval"]["top1"],
                "knn_top3": r["knn_eval"]["top3"],
                "head_top1": r["head_eval"]["top1"],
                "head_top3": r["head_eval"]["top3"],
                "timings": r["timings"],
            }
            for bb, r in results.items()
        },
    }
    Path(args.out).mkdir(parents=True, exist_ok=True)
    (Path(args.out) / "training-summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    if args.export:
        export_artifacts(res, classifier, Path(args.out), Path("api/artifacts"))
    print(json.dumps(summary, indent=2), flush=True)


if __name__ == "__main__":
    main()
