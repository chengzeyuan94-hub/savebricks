"""Count detections lying on bare floor in a household photo (wood floor), by colour proxy.

Rule (fixed before looking at any result; not tuned on the photos):
  * floor colour model = border band (4 % of the short side) minus pixels covered by any
    returned detection polygon; k-means (k=5) in CIE Lab, one Gaussian per cluster.
  * a pixel is floor-like if its smallest Mahalanobis distance to a cluster is <= 3.0.
  * a detection is "on floor" if >= 50 % of its polygon pixels are floor-like.

`validate` reproduces the reviewed 1024 px baseline proposals of IMG_7619 / IMG_7621
(evidence/recog-background/home-floor-labels.json, polygon hashes checked) and reports how
the proxy agrees with the manual floor IDs. Only numbers and IDs are printed.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

TAU = 3.0
FRAC = 0.5
K = 5


def floor_model(rgb: np.ndarray, polys: list[list[list[int]]], seed: int = 0):
    h, w = rgb.shape[:2]
    b = max(4, int(round(0.04 * min(h, w))))
    band = np.zeros((h, w), bool)
    band[:b] = band[-b:] = True
    band[:, :b] = band[:, -b:] = True
    covered = np.zeros((h, w), np.uint8)
    for p in polys:
        if len(p) >= 3:
            cv2.fillPoly(covered, [np.asarray(p, np.int32)], 1)
    sel = band & (covered == 0)
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    px = lab[sel]
    rng = np.random.default_rng(seed)
    if len(px) > 60000:
        px = px[rng.choice(len(px), 60000, replace=False)]
    crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 50, 0.5)
    cv2.setRNGSeed(seed)
    _, lbl, _ = cv2.kmeans(px, K, None, crit, 3, cv2.KMEANS_PP_CENTERS)
    comps = []
    for k in range(K):
        x = px[lbl.ravel() == k]
        if len(x) < 50:
            continue
        mu = x.mean(0)
        cov = np.cov(x.T) + np.eye(3) * 4.0
        comps.append((mu, np.linalg.inv(cov)))
    flat = lab.reshape(-1, 3)
    best = np.full(len(flat), np.inf, np.float32)
    for mu, icov in comps:
        d = flat - mu
        best = np.minimum(best, np.sqrt(np.einsum("ij,jk,ik->i", d, icov, d)))
    return (best <= TAU).reshape(h, w), {"band_px": int(sel.sum()), "clusters": len(comps)}


def on_floor(floorlike: np.ndarray, det: dict) -> tuple[bool, float]:
    m = np.zeros(floorlike.shape, np.uint8)
    cv2.fillPoly(m, [np.asarray(det["polygon"], np.int32)], 1)
    n = int(m.sum())
    if n == 0:
        return False, 0.0
    f = float(floorlike[m.astype(bool)].mean())
    return f >= FRAC, f


def count(image_path: Path, response: dict) -> dict:
    rgb = np.asarray(Image.open(image_path).convert("RGB"))
    dets = response["detections"]
    fl, info = floor_model(rgb, [d["polygon"] for d in dets])
    flags = [on_floor(fl, d) for d in dets]
    ids = [d["id"] for d, (ok, _) in zip(dets, flags) if ok]
    conf_ids = [d["id"] for d, (ok, _) in zip(dets, flags) if ok and not d["uncertain"]]
    cat_ids = [d["id"] for d, (ok, _) in zip(dets, flags) if ok and d["part"] != "other"]
    return {"floor": len(ids), "floor_confident": len(conf_ids), "floor_catalogue_first_guess": len(cat_ids),
            "floor_ids": ids, "floor_confident_ids": conf_ids, "model": info}


def validate() -> dict:
    from api.colour import ColourMatcher
    from api.foreground_pipeline import classify_foreground
    from api.segment import BrickSegmenter
    from api.shape import ShapeClassifier

    labels = json.loads((ROOT / "evidence/recog-background/home-floor-labels.json").read_text())
    seg = BrickSegmenter()
    shape = ShapeClassifier(str(ROOT), weights=ROOT / "api/artifacts")
    colours = ColourMatcher(str(ROOT))
    out = {}
    for rec in labels["photos"]:
        path = ROOT / "data/real-home/img" / (rec["photo"] + ".jpg")
        assert hashlib.sha256(path.read_bytes()).hexdigest() == rec["originalSha256"]
        with Image.open(path) as src:
            img = ImageOps.exif_transpose(src).convert("RGB")
        img.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
        s = seg.segment(img)
        resp = classify_foreground(img, s, shape, colours, use_gate=False, head=None)
        dets = resp["detections"]
        hashes = {d["id"]: hashlib.sha256(json.dumps(d["polygon"], separators=(",", ":")).encode()).hexdigest() for d in dets}
        same = len(dets) == rec["baselineCandidates"] and all(hashes.get(k) == v for k, v in rec["floorPolygonsSha256"].items())
        rgb = np.asarray(img)
        fl, info = floor_model(rgb, [d["polygon"] for d in dets])
        flagged = {d["id"] for d in dets if on_floor(fl, d)[0]}
        manual = set(rec["floorIds"])
        amb = set(rec["ambiguousIds"])
        nonfloor = {d["id"] for d in dets} - manual - amb
        out[rec["photo"]] = {
            "geometry_reproduced": same,
            "candidates": len(dets),
            "manual_floor": len(manual),
            "proxy_flags_manual_floor": len(flagged & manual),
            "proxy_flags_non_floor": len(flagged & nonfloor),
            "non_floor": len(nonfloor),
            "proxy_flags_ambiguous": len(flagged & amb),
            "missed_floor_ids": sorted(manual - flagged),
            "false_floor_ids": sorted(flagged & nonfloor),
            "model": info,
        }
        print(rec["photo"], json.dumps(out[rec["photo"]]), flush=True)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    v = sub.add_parser("validate")
    v.add_argument("--out", required=True)
    c = sub.add_parser("count")
    c.add_argument("--responses", required=True, help="directory with <photo>.json responses")
    c.add_argument("--out", required=True)
    args = ap.parse_args()
    if args.cmd == "validate":
        Path(args.out).write_text(json.dumps({"rule": {"tau": TAU, "frac": FRAC, "k": K}, "photos": validate()}, indent=2))
        return
    res = {}
    for n in range(7618, 7624):
        name = f"IMG_{n}"
        rp = Path(args.responses) / f"{name}.json"
        if rp.exists():
            res[name] = count(ROOT / f"data/real-home/img2048/{name}.jpg", json.loads(rp.read_text()))
    Path(args.out).write_text(json.dumps({"rule": {"tau": TAU, "frac": FRAC, "k": K}, "photos": res}, indent=2))
    print(json.dumps({k: {kk: v[kk] for kk in ("floor", "floor_confident", "floor_catalogue_first_guess")} for k, v in res.items()}))


if __name__ == "__main__":
    main()
