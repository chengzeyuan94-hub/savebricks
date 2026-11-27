"""Gdańsk public LEGO datasets: class mapping and grouped train/test split.

Reads data/real-public/images/<category>/<folder>/*.jpg ("Images of LEGO bricks", CC BY 4.0,
DOI 10.34808/3gzd-gm31) and writes data/real-public/MAPPING.json and SPLIT.json.

Folder names are LDraw/BrickLink ids; merged moulds are joined with "_" (e.g. 3004_3065).
A folder maps to one of the 23 target classes when any of its ids is a target class
(3065 is the 1x2 brick without bottom tube and looks like 3004; 6223 is 2x2 with a different
bottom and looks like 3003). All other folders are real "other" negatives.

Split: grouped by capture group. File names carry a 4-character random capture id
(e.g. ``05eH_3001_1608585985936.jpg``, ``P38_FGwl_P38_1618390471112.jpg``,
``c0_2_B12_7wjl_original_1618304674910.jpg`` = crop 0_2 of original photo 7wjl); all frames and
crops of one capture id go to the same side. 20 % of groups are test (hash of the id).

    python eval/real_public.py
"""

from __future__ import annotations

import hashlib
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "real-public"
TARGETS = [
    "3024", "3023", "3623", "3710", "3666", "3460", "3022", "3021", "3020", "3795", "3034", "3031", "3032",
    "3005", "3004", "3622", "3010", "3009", "3008", "3003", "3002", "3001", "2456",
]
TEST_FRACTION = 0.2
_ID = re.compile(r"^[A-Za-z0-9]{4}$")


def foreground_mask(image: np.ndarray) -> np.ndarray:
    """Mask of the single brick in a Gdańsk photo (plain light background, brick roughly centred).

    The photos carry no masks; the recogniser's crop needs one (background is set to grey).
    Border colour model in Lab (lightness down-weighted so soft shadows stay background),
    Otsu threshold on the colour distance, morphology, then the largest central component.
    """
    h, w = image.shape[:2]
    s = min(1.0, 384.0 / max(h, w))
    small = cv2.resize(image, (max(1, round(w * s)), max(1, round(h * s))), interpolation=cv2.INTER_AREA) if s < 1 else image
    lab = cv2.cvtColor(small, cv2.COLOR_RGB2LAB).astype(np.float32)
    b = max(2, min(small.shape[:2]) // 25)
    border = np.concatenate([lab[:b].reshape(-1, 3), lab[-b:].reshape(-1, 3), lab[:, :b].reshape(-1, 3), lab[:, -b:].reshape(-1, 3)])
    med = np.median(border, axis=0)

    def dist_of(x: np.ndarray) -> np.ndarray:
        d = x - med
        return np.sqrt((0.5 * d[..., 0]) ** 2 + d[..., 1] ** 2 + d[..., 2] ** 2)

    dist = dist_of(lab)
    bd = dist_of(border)
    d8 = np.clip(dist * 2, 0, 255).astype(np.uint8)
    otsu, _ = cv2.threshold(d8, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    thr = max(otsu / 2.0, float(np.percentile(bd, 99)) + 2.0, 6.0)
    m = (dist > thr).astype(np.uint8)
    k = max(3, (min(small.shape[:2]) // 60) | 1)
    ker = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, ker, iterations=2)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, ker)
    n, lab_cc, stats, cent = cv2.connectedComponentsWithStats(m, 8)
    if n <= 1:
        return np.ones((h, w), dtype=bool)
    cx, cy = small.shape[1] / 2, small.shape[0] / 2
    score = [stats[i, cv2.CC_STAT_AREA] / (1 + np.hypot(cent[i][0] - cx, cent[i][1] - cy) / max(small.shape[:2])) for i in range(1, n)]
    best = 1 + int(np.argmax(score))
    m = (lab_cc == best).astype(np.uint8)
    cnts, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    m = np.zeros_like(m)
    cv2.drawContours(m, cnts, -1, 1, thickness=-1)  # fill holes (tubes, studs)
    if m.sum() < 0.01 * m.size:
        return np.ones((h, w), dtype=bool)
    if s < 1:
        m = cv2.resize(m, (w, h), interpolation=cv2.INTER_NEAREST)
    return m.astype(bool)


def brick_mask(image: np.ndarray) -> np.ndarray:
    """foreground_mask refined by GrabCut at <= 256 px (checked by eye on 20 samples:
    `.tmp/gdansk_masks2.jpg`; better on soft shadows and dark parts). Falls back to the
    whole frame when the result is implausibly small (photos are tight crops)."""
    h, w = image.shape[:2]
    s = min(1.0, 256.0 / max(h, w))
    sm = cv2.resize(image, (max(1, round(w * s)), max(1, round(h * s))), interpolation=cv2.INTER_AREA) if s < 1 else image
    init = foreground_mask(sm)
    g = np.full(sm.shape[:2], cv2.GC_PR_BGD, np.uint8)
    g[init] = cv2.GC_PR_FGD
    b = max(1, min(sm.shape[:2]) // 40)
    border = np.zeros(sm.shape[:2], bool)
    border[:b] = border[-b:] = True
    border[:, :b] = border[:, -b:] = True
    g[border & ~init] = cv2.GC_BGD
    try:
        cv2.grabCut(cv2.cvtColor(sm, cv2.COLOR_RGB2BGR), g, None, np.zeros((1, 65)), np.zeros((1, 65)), 4, cv2.GC_INIT_WITH_MASK)
    except cv2.error:
        pass
    m = ((g == cv2.GC_FGD) | (g == cv2.GC_PR_FGD)).astype(np.uint8)
    n, lab_cc, stats, _ = cv2.connectedComponentsWithStats(m, 8)
    if n > 1:
        m = (lab_cc == 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))).astype(np.uint8)
    cnts, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    m = np.zeros_like(m)
    cv2.drawContours(m, cnts, -1, 1, thickness=-1)
    if m.sum() < 0.03 * m.size:
        return np.ones((h, w), dtype=bool)
    if s < 1:
        m = cv2.resize(m, (w, h), interpolation=cv2.INTER_NEAREST)
    return m.astype(bool)


def cached_brick_mask(rel: str, image: np.ndarray) -> np.ndarray:
    """brick_mask of data/real-public/images/<rel>, cached in data/real-public/masks/<rel>.png.
    Only valid for the stored image size (a downscaled upload is resized nearest)."""
    cache = DATA / "masks" / (rel + ".png")
    m = cv2.imread(str(cache), cv2.IMREAD_GRAYSCALE) if cache.exists() else None
    if m is None:
        full = cv2.cvtColor(cv2.imread(str(DATA / "images" / rel)), cv2.COLOR_BGR2RGB)
        m = brick_mask(full).astype(np.uint8) * 255
        cache.parent.mkdir(parents=True, exist_ok=True)
        cv2.imwrite(str(cache), m)
    if m.shape[:2] != image.shape[:2]:
        m = cv2.resize(m, (image.shape[1], image.shape[0]), interpolation=cv2.INTER_NEAREST)
    return m > 127


def _precompute(rel: str) -> None:
    cache = DATA / "masks" / (rel + ".png")
    if not cache.exists():
        cached_brick_mask(rel, np.zeros((1, 1, 3), np.uint8))


def load_split(side: str, max_other: int, seed: int = 20261128) -> list[tuple[str, str, str]]:
    """All target-class rows of one side plus a fixed random sample of `max_other` other rows."""
    import random

    rows = json.loads((DATA / "SPLIT.json").read_text())[side]
    tgt = [tuple(r) for r in rows if r[1] != "other"]
    oth = [tuple(r) for r in rows if r[1] == "other"]
    random.Random(seed).shuffle(oth)
    return tgt + oth[:max_other]


def folder_class(folder: str) -> str:
    ids = folder.split("_")
    for i in ids:
        if i in TARGETS:
            return i
    return "other"


def capture_group(name: str) -> str:
    stem = Path(name).stem
    stem = re.sub(r"^c\d+_\d+_", "", stem)
    toks = [t for t in stem.split("_") if not t.startswith("original")]
    if len(toks) >= 2:
        toks = toks[:-1]  # timestamp
    counts = Counter(toks)
    cands = [t for t in toks if counts[t] == 1 and _ID.match(t)]
    # labels are part ids / batch tags (3001, B12, Bs20, Pin19, T28); random ids mix letters and digits
    # freely. When two candidates remain, the label is the one that also names the folder or batch.
    if len(cands) > 1:
        rnd = [t for t in cands if not re.fullmatch(r"\d+[a-z]?|[A-Z][a-z]{0,2}\d+", t)]
        cands = rnd or cands
    if cands:
        return cands[0]
    return "ts" + stem.split("_")[-1][:-4]  # 10 s bucket fallback


def is_test(group: str) -> bool:
    h = int(hashlib.sha1(group.encode()).hexdigest()[:8], 16)
    return (h % 1000) < TEST_FRACTION * 1000


def main() -> None:
    img_root = DATA / "images"
    folders = sorted(p for p in img_root.glob("*/*") if p.is_dir())
    mapping = {}
    items = []
    for f in folders:
        rel = f.relative_to(img_root).as_posix()
        cls = folder_class(f.name)
        files = sorted(p.name for p in f.glob("*.jpg"))
        mapping[rel] = {"class": cls, "images": len(files)}
        for n in files:
            items.append((rel + "/" + n, cls, capture_group(n)))
    groups = defaultdict(set)
    for path, cls, g in items:
        groups[g].add(cls)
    # stratified by class: per class, groups ordered by hash, the first ceil(20 %) go to test
    # (a plain hash split left 3460 and 3008 without any test image)
    by_class = defaultdict(set)
    for path, cls, g in items:
        by_class[cls].add(g)
    test_groups = set()
    for cls, gs in by_class.items():
        order = sorted(gs - test_groups, key=lambda g: hashlib.sha1(g.encode()).hexdigest())
        k = max(1, -(-len(order) * int(TEST_FRACTION * 100) // 100)) if len(order) >= 3 else 0
        test_groups.update(order[:k])
    split = {"train": [], "test": []}
    per_class = defaultdict(lambda: {"train": 0, "test": 0})
    for path, cls, g in items:
        side = "test" if g in test_groups else "train"
        split[side].append([path, cls, g])
        per_class[cls][side] += 1
    multi = sum(1 for s in groups.values() if len(s) > 1)
    (DATA / "MAPPING.json").write_text(json.dumps({
        "dataset": "Images of LEGO bricks v1.0, DOI 10.34808/3gzd-gm31, CC BY 4.0",
        "targets": TARGETS,
        "rule": "folder ids joined by '_' are merged moulds; folder -> target class if any id is a target, else 'other'",
        "per_class": {c: per_class[c] for c in TARGETS + ["other"]},
        "folders": mapping,
    }, indent=1))
    (DATA / "SPLIT.json").write_text(json.dumps({
        "rule": "grouped by 4-char capture id in file name; per class, groups ordered by sha1(id), first ceil(20%) -> test",
        "groups": len(groups),
        "groups_spanning_classes": multi,
        "train": split["train"],
        "test": split["test"],
    }))
    print(f"{len(items)} images, {len(groups)} capture groups ({multi} span >1 class)")
    for c in TARGETS + ["other"]:
        print(f"  {c:6s} train {per_class[c]['train']:6d}  test {per_class[c]['test']:5d}")


if __name__ == "__main__":
    import sys

    if len(sys.argv) > 1 and sys.argv[1] == "masks":
        # precompute masks for the rows training and evaluation use
        from multiprocessing import Pool

        rels = [r[0] for r in load_split("train", 3000)] + [r[0] for r in load_split("test", 2000, seed=20261128)]
        with Pool(8) as pool:
            for i, _ in enumerate(pool.imap_unordered(_precompute, rels, chunksize=32)):
                if i % 2000 == 0:
                    print(i, len(rels), flush=True)
    else:
        main()
