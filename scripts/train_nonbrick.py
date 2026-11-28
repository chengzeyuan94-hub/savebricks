"""Train a binary objectness head on real brick crops and known empty synthetic surfaces."""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import sys

import cv2
import numpy as np
from sklearn.ensemble import GradientBoostingClassifier

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from api.nonbrick import ARTIFACT, FEATURES, NonBrickHead, features
from eval.tune_pipeline_val import validation_images


def fold(key):
    # All variants of a scene seed, or captures of the same real part, move together.
    value = int.from_bytes(hashlib.sha256(str(key).encode()).digest()[:4], "big") % 10
    return "training" if value < 6 else "calibration" if value < 8 else "holdout"


def add(rows, group, target, category, surface, rgb, mask):
    row = features(rgb, mask)
    if row is not None:
        rows.append((row, group, target, category, surface))


def render_examples(rows, group, folder, meta_path, rng):
    meta = json.loads(meta_path.read_text())
    stem = meta_path.stem
    rgb = cv2.cvtColor(cv2.imread(str(folder / "img" / (stem + ".jpg"))), cv2.COLOR_BGR2RGB)
    ids = cv2.imread(str(folder / "inst" / (stem + ".png")))
    side = int(rng.choice([384, 576, 768, 1024]))
    size = tuple(round(x * min(1, side / max(rgb.shape[:2]))) for x in rgb.shape[:2][::-1])
    rgb = cv2.resize(rgb, size, interpolation=cv2.INTER_AREA)
    ids = cv2.resize(ids, size, interpolation=cv2.INTER_NEAREST)
    ids = ids[:, :, 2].astype(np.int32) + ids[:, :, 1].astype(np.int32)*256 + ids[:, :, 0].astype(np.int32)*65536
    surface = meta["background"]["family"]
    labels = {int(i["id"]): str(i["part"]) for i in meta["instances"]}
    height, width = ids.shape
    occupied = (ids != 0).astype(np.uint8)
    # True pieces, including distracting moulds. Jitter the masks to expose the
    # classifier to imperfect SAM boundaries as well as perfect renderer silhouettes.
    for idx in rng.permutation(list(labels))[:12]:
        mask = (ids == idx).astype(np.uint8)
        if mask.sum() < 30:
            continue
        kind = "other-brick" if labels[idx].startswith("other") else "brick"
        if rng.random() < 0.45:
            morph = cv2.MORPH_DILATE if rng.random() < 0.5 else cv2.MORPH_ERODE
            mask = cv2.morphologyEx(mask, morph, np.ones((3, 3), np.uint8))
        add(rows, group, 0, kind, surface, rgb, mask)
        if rng.random() < 0.35:
            # Paint the piece the local backdrop colour, preserving shape, specular
            # differences and luminance shading. Distinct from unaltered real positives.
            region = ids == idx
            around = cv2.dilate(region.astype(np.uint8), np.ones((17,17), np.uint8)).astype(bool) & ~occupied.astype(bool)
            if np.sum(around) >= 8:
                painted = rgb.copy()
                pixels = rgb[region].astype(np.float32)
                pixels += np.median(rgb[around], axis=0) - np.median(pixels, axis=0)
                painted[region] = np.clip(pixels, 0, 255).astype(np.uint8)
                add(rows, group, 0, "background-colour-brick", surface, painted, mask)
    # Sample unoccupied pixels and spaces beside pieces at multiple physical scales.
    dist = cv2.distanceTransform((1-occupied), cv2.DIST_L2, 3)
    for source in ["surface", "shadow", "gap"]:
        ys, xs = np.nonzero((dist > 0) & (dist < 12)) if source == "gap" else np.nonzero(dist > 4)
        if not len(ys):
            continue
        for i in rng.choice(len(ys), min(6, len(ys)), replace=False):
            x, y = int(xs[i]), int(ys[i])
            w, h = map(int, rng.integers(10, max(12, min(size)//7), size=2))
            x0, x1 = max(0, x-w), min(width, x+w+1)
            y0, y1 = max(0, y-h), min(height, y+h+1)
            crop = rgb[y0:y1, x0:x1]
            bg = ids[y0:y1, x0:x1] == 0
            # Different outlines, independent of whether the patch is background
            # or a shadow. Negative gap masks may touch true piece boundaries.
            ellipse = np.zeros(bg.shape, np.uint8)
            cv2.ellipse(ellipse, (x-x0, y-y0), (max(3,w//2), max(3,h//2)), float(rng.integers(180)), 0, 360, 1,-1)
            proposal = ellipse & bg
            if source == "gap":
                _, components = cv2.connectedComponents(proposal)
                label = components[y-y0, x-x0]
                if not label:
                    continue
                proposal = (components == label).astype(np.uint8)
                if rng.random() < .5:
                    proposal = cv2.dilate(proposal, np.ones((3,3), np.uint8))
            if proposal.sum() < 18 or np.mean(bg[proposal.astype(bool)]) < .85:
                continue
            if source == "shadow":
                alpha = cv2.GaussianBlur(ellipse.astype(np.float32), (0,0), max(1.3, min(w,h)/8))
                crop = (crop.astype(np.float32)*(1-rng.uniform(.15,.48)*alpha[:,:,None])).astype(np.uint8)
            add(rows, group, 1, source, surface, crop, proposal)


def real_examples(rows, root, rng):
    sources = defaultdict(list)
    for filename, part, capture in json.loads((root / "SPLIT.json").read_text())["train"]:
        path = root / "masks" / (filename + ".png")
        if path.is_file():
            sources[(fold("real/" + capture), "real-other" if part == "other" else "real-target")].append((filename, capture))
    for (split, kind), files in sources.items():
        seen = set()
        for i in rng.permutation(len(files)):
            filename, capture = files[i]
            if capture in seen:
                continue
            seen.add(capture)
            rgb = cv2.imread(str(root / "images" / filename))
            mask = cv2.imread(str(root / "masks" / (filename + ".png")), cv2.IMREAD_GRAYSCALE)
            rgb = cv2.cvtColor(rgb, cv2.COLOR_BGR2RGB)
            add(rows, split, 0, kind, "real-public", rgb, mask > 127)
            if len(seen) >= (90 if split == "training" else 45):
                break


def split_counts(rows):
    return {key: dict(Counter(row[3] for row in rows if row[1] == key)) for key in ["training","calibration","holdout"]}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=Path(ARTIFACT).parent)
    parser.add_argument("--per-source", type=int, default=42, help="independent scene groups per renderer/arrangement")
    args = parser.parse_args()
    cv2.setNumThreads(1)
    rng = np.random.default_rng(341210)
    protected = validation_images("catalog/classes-23.json", 2500, 8000, 1600, .28)
    protected_seeds = {json.loads((folder/"meta"/(stem+".json")).read_text())["seed"]
                       for vals in protected.values() for folder, stem in vals}
    rows = []
    manifest = []
    materials = defaultdict(set)
    for source in ["synth", "synth-bl"]:
        for layout in ["train-spread","train-crowded"]:
            folder = Path("data") / source / layout
            by_fold = defaultdict(list)
            for path in sorted((folder / "meta").glob("*.json")):
                meta = json.loads(path.read_text())
                if meta["seed"] not in protected_seeds:
                    by_fold[fold(meta["seed"])].append(path)
            for group in ["training", "calibration", "holdout"]:
                candidates = by_fold[group]
                n = args.per_source if group == "training" else max(8, args.per_source // 3)
                for i in rng.permutation(len(candidates))[:n]:
                    path = candidates[i]
                    render_examples(rows, group, folder, path, rng)
                    meta = json.loads(path.read_text())
                    bg = meta["background"]
                    surface = bg["family"]
                    materials[surface].add(bg["params"].get("material", "procedural:"+str(meta["seed"])))
                    manifest.append([group, str(path), meta["seed"], surface])
    real_examples(rows, Path("data/real-public"), rng)
    x = np.asarray([r[0] for r in rows])
    y = np.asarray([r[2] for r in rows])
    split = np.asarray([r[1] for r in rows])
    kinds = np.asarray([r[3] for r in rows])
    use = split == "training"
    model = GradientBoostingClassifier(n_estimators=72, max_depth=3, min_samples_leaf=14, learning_rate=.085, random_state=31)
    model.fit(x[use], y[use])
    p = model.predict_proba(x)[:,1]
    # Choose the most sensitive threshold with fewer than 0.5% calibration
    # errors in each protected positive group, including real and camouflaged pieces.
    threshold = 0.50
    for kind in np.unique(kinds[y==0]):
        subset = p[(split=="calibration") & (kinds==kind)]
        if len(subset) == 0:
            raise RuntimeError("Missing calibration positives: " + kind)
        allowed = int(np.floor(.005*len(subset)))
        cutoff = np.sort(subset)[::-1][allowed]
        threshold = max(threshold, float(np.nextafter(cutoff, 1.0)))
    trees = []
    for estimator in model.estimators_[:,0]:
        t = estimator.tree_
        trees.append(dict(left=t.children_left.tolist(),right=t.children_right.tolist(),feature=t.feature.tolist(),
                          threshold=t.threshold.tolist(),value=t.value[:,0,0].tolist()))
    prior = np.mean(y[use])
    spec = dict(version=1, label="not-a-brick", features=FEATURES, threshold=threshold,
                intercept=float(np.log(prior/(1-prior))), learningRate=model.learning_rate, trees=trees)
    loaded = NonBrickHead(spec)
    runtime = loaded.scores(x)
    if np.max(np.abs(runtime-p)) > 1e-7:
        raise RuntimeError("Portable evaluator disagrees with fitted head")
    # NumPy and sklearn may disagree by one ULP exactly at the calibration cutoff.
    for kind in np.unique(kinds[y==0]):
        sub = runtime[(split=="calibration") & (kinds==kind)]
        threshold = max(threshold, float(np.nextafter(np.sort(sub)[::-1][int(.005*len(sub))], 1.0)))
    spec["threshold"] = threshold
    metrics = {}
    for subset in ["calibration", "holdout"]:
        metrics[subset] = {}
        for kind in sorted(set(kinds)):
            scores = runtime[(split==subset)&(kinds==kind)]
            metrics[subset][kind] = dict(samples=len(scores), rejected=int((scores>=threshold).sum()))
    args.out.mkdir(exist_ok=True, parents=True)
    (args.out / "nonbrick-head.json").write_text(json.dumps(spec,separators=(",",":"))+"\n")
    report = dict(threshold=threshold, protectedExistingValidationSeeds=len(protected_seeds),
                  classes="brick including out-of-catalogue / not-a-brick", counts=split_counts(rows), metrics=metrics,
                  backgrounds={k: sorted(v) for k,v in sorted(materials.items())}, sceneGroups=manifest)
    (args.out / "nonbrick-training.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
    print(json.dumps({"threshold":threshold,"counts":report["counts"],"metrics":metrics}))


if __name__ == "__main__":
    main()
