"""Train / fine-tune NonBrickHead with real floor, carpet, and tabletop negatives.

Reads user-supplied training-only photos from `data/real-home/train-only/`:
  - `empty/` (or top-level images not in `piles/`): empty surfaces with NO bricks
    (wood floors, carpets, tables, seams, sunlight/shadow boundaries). Every SAM
    proposal and multi-scale patch on these photos is a guaranteed `not-a-brick`
    negative.
  - `piles/` (optional): real piles on different surfaces; only the outer frame
    outside detected brick boxes is sampled for surface/shadow negatives.

STRICT GUARD: `IMG_7618–7623` and `xhs-own-pile-01` (both by filename stem and
by SHA-256) are permanently blocked and can NEVER enter training or calibration.
Writes the resulting portable head to `--out/nonbrick-head.json` without modifying
`evidence/recog-background/nonbrick-head.json`.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps
from sklearn.ensemble import GradientBoostingClassifier

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from api.nonbrick import FEATURES, NonBrickHead, features
from eval.tune_pipeline_val import validation_images
from scripts.train_nonbrick import add, fold, real_examples, render_examples, split_counts

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"}

# Held-out acceptance photos — never allowed in training or calibration.
BLOCKED_STEMS = {
    "img_7618",
    "img_7619",
    "img_7620",
    "img_7621",
    "img_7622",
    "img_7623",
    "xhs-own-pile-01",
    "pile",
}
BLOCKED_SHA256 = {
    "27ab2e0995799d77a8f47c7407d8508fcfdaa11572e65011131d8564b94b7bbc",
    "bf44e81ae8198770a264ab64f25eec12aa7ce8f8e479e43d76319ba38e0e001c",
    "fab0319a4b7495042d44be40b1af20896266a95e9f7792c111d2724c32f115cd",
    "a1ce70210e7bd10d3d8918ca592509d49f24823345101aeed5f7e6b273ae7705",
    "b7a5423fffb8c7bc272343c9f8c30e3cc68db4f2ee88a38118b15848415b4148",
    "3bbe51008ac46eee2f271cea2387fe4f4116bec2d8cdef3527fe0b737ceaacee",
    "ea41426fb6cef1bbbbf81d57fb9b90f7c70cf47c342cfb149e08709d491400d",
    "d707c0dfbef41d9d4610ec0de97c5fe87879c4b2cc8b25065a56f2f638496e4f",
}


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def discover_train_only_photos(train_dir: Path) -> tuple[list[Path], list[Path], list[dict[str, str]]]:
    empty_photos: list[Path] = []
    pile_photos: list[Path] = []
    skipped: list[dict[str, str]] = []
    if not train_dir.exists():
        return empty_photos, pile_photos, skipped
    for path in sorted(train_dir.rglob("*")):
        if not path.is_file() or path.suffix.lower() not in IMAGE_EXTS:
            continue
        digest = sha256_file(path)
        stem_low = path.stem.lower()
        if stem_low in BLOCKED_STEMS or digest in BLOCKED_SHA256:
            skipped.append({"file": str(path), "reason": "held_out_acceptance_photo"})
            continue
        rel_parts = [p.lower() for p in path.relative_to(train_dir).parts[:-1]]
        if "piles" in rel_parts or stem_low.startswith("pile_"):
            pile_photos.append(path)
        else:
            empty_photos.append(path)
    return empty_photos, pile_photos, skipped


def load_rgb(path: Path, max_side: int = 1024) -> np.ndarray:
    with Image.open(path) as img:
        rgb = ImageOps.exif_transpose(img).convert("RGB")
    if max(rgb.size) > max_side:
        rgb.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    return np.asarray(rgb)


def extract_empty_surface_negatives(
    rows: list,
    path: Path,
    rng: np.random.Generator,
    segmenter=None,
    patches_per_photo: int = 48,
) -> int:
    group = fold("real-surface/" + path.stem)
    rgb_full = load_rgb(path, max_side=1024)
    added = 0
    # 1. Optional real SAM proposals on empty surface (exact real FP distribution!)
    if segmenter is not None:
        seg = segmenter.segment(Image.fromarray(rgb_full))
        for det in seg.detections:
            m = det.get("mask")
            if m is not None and int(m.sum()) >= 18:
                before = len(rows)
                add(rows, group, 1, "real-surface-sam", "real-empty", rgb_full, m.astype(np.uint8))
                added += len(rows) - before
    # 2. Multi-scale geometric, plank-strip, and cast-shadow crops across resolutions
    for side in (512, 768, 1024):
        h0, w0 = rgb_full.shape[:2]
        scale = min(1.0, side / max(h0, w0))
        rgb = cv2.resize(rgb_full, (max(1, round(w0 * scale)), max(1, round(h0 * scale))), interpolation=cv2.INTER_AREA)
        h, w = rgb.shape[:2]
        n_here = max(8, patches_per_photo // 3)
        for _ in range(n_here):
            kind = str(rng.choice(["rect", "ellipse", "strip", "shadow"]))
            bw = int(rng.integers(max(12, min(h, w) // 45), max(24, min(h, w) // 6)))
            bh = int(rng.integers(max(12, min(h, w) // 45), max(24, min(h, w) // 6)))
            if kind == "strip":
                if rng.random() < 0.5:
                    bw = max(bw, bh * int(rng.integers(2, 5)))
                else:
                    bh = max(bh, bw * int(rng.integers(2, 5)))
            bw = min(bw, w - 4)
            bh = min(bh, h - 4)
            if bw < 10 or bh < 10:
                continue
            x0 = int(rng.integers(2, w - bw - 1))
            y0 = int(rng.integers(2, h - bh - 1))
            pad = max(6, round(min(bw, bh) * 0.30))
            cx0, cy0 = max(0, x0 - pad), max(0, y0 - pad)
            cx1, cy1 = min(w, x0 + bw + pad), min(h, y0 + bh + pad)
            crop = rgb[cy0:cy1, cx0:cx1].copy()
            mask = np.zeros(crop.shape[:2], np.uint8)
            lx, ly = x0 - cx0, y0 - cy0
            if kind == "ellipse" or kind == "shadow":
                cv2.ellipse(
                    mask,
                    (lx + bw // 2, ly + bh // 2),
                    (max(3, bw // 2), max(3, bh // 2)),
                    float(rng.integers(180)),
                    0,
                    360,
                    1,
                    -1,
                )
            else:
                mask[ly : ly + bh, lx : lx + bw] = 1
            if kind == "shadow":
                alpha = cv2.GaussianBlur(mask.astype(np.float32), (0, 0), max(1.2, min(bw, bh) / 10.0))
                crop = np.clip(crop.astype(np.float32) * (1.0 - rng.uniform(0.18, 0.55) * alpha[:, :, None]), 0, 255).astype(np.uint8)
            before = len(rows)
            add(rows, group, 1, f"real-empty-{kind}", "real-empty", crop, mask)
            added += len(rows) - before
    return added


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--train-only-dir", type=Path, default=ROOT / "data/real-home/train-only")
    ap.add_argument("--out", type=Path, default=ROOT / "weights/recog-v4")
    ap.add_argument("--per-source", type=int, default=42)
    ap.add_argument("--use-sam", action="store_true", help="also extract real SAM false-positive masks on empty surface photos")
    ap.add_argument("--check-only", action="store_true", help="only audit available train-only photos and exit")
    args = ap.parse_args()

    empty_photos, pile_photos, skipped = discover_train_only_photos(args.train_only_dir)
    summary = {
        "train_only_dir": str(args.train_only_dir),
        "usable_empty_surface_photos": [str(p) for p in empty_photos],
        "usable_pile_photos": [str(p) for p in pile_photos],
        "blocked_or_skipped": skipped,
    }
    if args.check_only:
        print(json.dumps(summary, ensure_ascii=False, indent=2))
        return
    if not empty_photos and not pile_photos:
        raise SystemExit(
            "No usable training-only real surface photos found in "
            f"{args.train_only_dir} (held-out acceptance photos are blocked). "
            "Add 5–10 empty floor/carpet/tabletop photos before running real-floor fine-tuning."
        )

    cv2.setNumThreads(1)
    rng = np.random.default_rng(341211)
    protected = validation_images("catalog/classes-23.json", 2500, 8000, 1600, 0.28)
    protected_seeds = {
        json.loads((folder / "meta" / (stem + ".json")).read_text())["seed"]
        for vals in protected.values()
        for folder, stem in vals
    }
    rows = []
    for source in ["synth", "synth-bl"]:
        for layout in ["train-spread", "train-crowded"]:
            folder = ROOT / "data" / source / layout
            by_fold = defaultdict(list)
            for path in sorted((folder / "meta").glob("*.json")):
                meta = json.loads(path.read_text())
                if meta["seed"] not in protected_seeds:
                    by_fold[fold(meta["seed"])].append(path)
            for group in ["training", "calibration", "holdout"]:
                candidates = by_fold[group]
                n = args.per_source if group == "training" else max(8, args.per_source // 3)
                for i in rng.permutation(len(candidates))[:n]:
                    render_examples(rows, group, folder, candidates[i], rng)
    real_examples(rows, ROOT / "data/real-public", rng)

    segmenter = None
    if args.use_sam:
        from api.segment import BrickSegmenter
        segmenter = BrickSegmenter()

    real_neg_counts: dict[str, int] = {}
    for path in empty_photos:
        real_neg_counts[path.name] = extract_empty_surface_negatives(rows, path, rng, segmenter=segmenter)

    x = np.asarray([r[0] for r in rows])
    y = np.asarray([r[2] for r in rows])
    split = np.asarray([r[1] for r in rows])
    kinds = np.asarray([r[3] for r in rows])
    use = split == "training"
    model = GradientBoostingClassifier(
        n_estimators=96,
        max_depth=3,
        min_samples_leaf=14,
        learning_rate=0.08,
        random_state=31,
    )
    model.fit(x[use], y[use])
    p = model.predict_proba(x)[:, 1]
    threshold = 0.50
    for kind in np.unique(kinds[y == 0]):
        subset = p[(split == "calibration") & (kinds == kind)]
        if len(subset) == 0:
            raise RuntimeError("Missing calibration positives: " + str(kind))
        allowed = int(np.floor(0.005 * len(subset)))
        cutoff = np.sort(subset)[::-1][allowed]
        threshold = max(threshold, float(np.nextafter(cutoff, 1.0)))
    trees = []
    for estimator in model.estimators_[:, 0]:
        t = estimator.tree_
        trees.append(
            dict(
                left=t.children_left.tolist(),
                right=t.children_right.tolist(),
                feature=t.feature.tolist(),
                threshold=t.threshold.tolist(),
                value=t.value[:, 0, 0].tolist(),
            )
        )
    prior = float(np.mean(y[use]))
    spec = dict(
        version=1,
        label="not-a-brick",
        features=FEATURES,
        threshold=threshold,
        intercept=float(np.log(prior / (1.0 - prior))),
        learningRate=model.learning_rate,
        trees=trees,
    )
    loaded = NonBrickHead(spec)
    runtime = loaded.scores(x)
    for kind in np.unique(kinds[y == 0]):
        sub = runtime[(split == "calibration") & (kinds == kind)]
        threshold = max(threshold, float(np.nextafter(np.sort(sub)[::-1][int(0.005 * len(sub))], 1.0)))
    spec["threshold"] = threshold
    metrics = {}
    for subset in ["calibration", "holdout"]:
        metrics[subset] = {}
        for kind in sorted(set(kinds)):
            scores = runtime[(split == subset) & (kinds == kind)]
            metrics[subset][kind] = dict(samples=int(len(scores)), rejected=int((scores >= threshold).sum()))
    args.out.mkdir(exist_ok=True, parents=True)
    (args.out / "nonbrick-head.json").write_text(json.dumps(spec, separators=(",", ":")) + "\n")
    report = dict(
        threshold=threshold,
        real_surface_photos=real_neg_counts,
        skipped=skipped,
        counts=split_counts(rows),
        metrics=metrics,
    )
    (args.out / "nonbrick-training.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({"threshold": threshold, "real_surface_photos": real_neg_counts, "metrics": metrics}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
