"""Re-tune the shape thresholds on the full pipeline, using only train-derived validation scenes.

api/train.py tunes `uncertain`/`other` thresholds on clean ground-truth crops. Real detections
also contain fragments, merged pieces and distractors, so a threshold that is precise on clean
crops can be too permissive end-to-end. This script:

1. rebuilds the exact validation scene groups that api/train.py held out (same SEED, same call
   order, same options as `scripts/v2_jobs.sh train-23`) — these images were not used to train
   the head;
2. runs segmentation + shape classification on a fixed-seed sample of them (same upload size as
   the new recogniser), keeps the predictions before `finalize_predictions`;
3. grid-searches the same three thresholds as api/train.py with the same criterion (spread
   confident precision >= 0.90 and crowded >= 0.85, then the most confident correct answers),
   with metric definitions from eval/run_eval.py (23 classes; fragments/distractors count wrong).

No test image is read.

    python eval/tune_pipeline_val.py --weights weights/shape --per-set 10 --out weights/shape-pipethr
"""

from __future__ import annotations

import argparse
import copy
import json
import random
import shutil
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import api.train as T
from api.colour import ColourMatcher
from api.segment import BrickSegmenter
from api.shape import OTHER, ShapeClassifier, load_parts
from eval.run_eval import _seg_cached, build_gt, match_detections, prepare_upload

SETS = ["train-spread", "train-crowded"]


def validation_images(classes_file: str, max_other_refs: int, max_train: int, max_val: int, other_share: float) -> dict[str, list[tuple[Path, str]]]:
    """Replay api/train.collect_embeddings' random calls to get its held-out scene groups."""
    T.CLASSES = set(json.loads(Path(classes_file).read_text())["classes"])
    T.OTHER_SHARE = other_share
    rng = random.Random(T.SEED)
    parts = load_parts(".")
    ref_rows = T.read_index(Path("data/synth/refs/index.jsonl"))
    head_cat = T.head_catalogue(parts)
    for row in ref_rows:
        if str(row.get("part", OTHER)) not in head_cat:
            row["part"] = OTHER
    if max_other_refs:
        others = [r for r in ref_rows if r["part"] == OTHER]
        random.Random(T.SEED + 5).shuffle(others)
        keep = {id(r) for r in others[:max_other_refs]}
        ref_rows = [r for r in ref_rows if r["part"] != OTHER or id(r) in keep]
    T.split_refs(ref_rows, rng)
    out: dict[str, list[tuple[Path, str]]] = {}
    for root, tag in ((Path("data/synth"), ""), (Path("data/synth-bl"), "synth-bl:")):
        for s in SETS:
            scanned = T.scan_scene_candidates(root, s, parts, tag)
            train_rows, val_rows = T.split_scene_rows(scanned, rng, max_train, max_val)
            train_groups = {r["group"] for r in train_rows}
            stems = sorted({r["stem"] for r in val_rows if r["group"] not in train_groups})
            out[f"{root.name}/{s}"] = [(root / s, st) for st in stems]
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--weights", default="weights/shape")
    ap.add_argument("--classes", default="catalog/classes-23.json")
    ap.add_argument("--per-set", type=int, default=10)
    ap.add_argument("--max-side", type=int, default=2048)
    ap.add_argument("--max-other-refs", type=int, default=2500)
    ap.add_argument("--out", required=True, help="new weights dir: copy of --weights with re-tuned thresholds")
    args = ap.parse_args()
    classes = set(json.loads(Path(args.classes).read_text())["classes"])
    val = validation_images(args.classes, args.max_other_refs, 8000, 1600, 0.28)
    parts = load_parts(".")
    gt_parts = {k: v for k, v in parts.items() if k in classes}
    seg = BrickSegmenter()
    shape = ShapeClassifier(".", weights=args.weights)
    colour = ColourMatcher(".")
    records = []  # (setkind, preds_before_final, matched_true_part_or_None)
    used = {}
    for key, items in val.items():
        rnd = random.Random(20261128)
        sample = rnd.sample(items, min(args.per_set, len(items)))
        used[key] = [st for _, st in sample]
        kind = "spread" if "spread" in key else "crowded"
        for setdir, stem in sample:
            img = prepare_upload(Image.open(setdir / "img" / f"{stem}.jpg").convert("RGB"), args.max_side)
            res, _ = _seg_cached(img, seg)
            dets = res.detections
            # classify_detections without the final threshold step
            orig = shape.finalize_predictions
            captured = {}

            def capture(preds, _orig=orig):
                captured["preds"] = copy.deepcopy(preds)
                _orig(preds)

            shape.finalize_predictions = capture
            shape.classify_detections(img, dets)
            shape.finalize_predictions = orig
            scene = {"meta_path": setdir / "meta" / f"{stem}.json", "inst": setdir / "inst" / f"{stem}.png", "subset": "test-spread" if kind == "spread" else "test-crowded"}
            labels, infos = build_gt(scene, gt_parts, img.size)
            matches, _ = match_detections(dets, labels, infos)
            valid = [i for i, d in enumerate(dets) if "shape" in d]
            targets = sum(1 for g in infos if g["target"])
            for j, di in enumerate(valid):
                gi = matches.get(di)
                truth = str(infos[gi]["part"]) if (gi is not None and infos[gi]["target"]) else None
                records.append((kind, captured["preds"][j], truth))
            records.append((kind, None, ("__targets__", targets)))
            print(f"[tune] {key} {stem}: dets={len(dets)} targets={targets}", flush=True)

    def metrics(th: dict[str, float]) -> dict[str, float]:
        shape.thresholds.update(th)
        stats = {"spread": [0, 0, 0], "crowded": [0, 0, 0]}  # confident, correct, targets
        preds = [copy.copy(r[1]) for r in records if r[1] is not None]
        shape.finalize_predictions(preds)
        it = iter(preds)
        for kind, p, truth in records:
            if p is None:
                stats[kind][2] += truth[1]
                continue
            q = next(it)
            part = q.part if q.part in classes else OTHER
            if (not q.uncertain) and part != OTHER:
                stats[kind][0] += 1
                stats[kind][1] += int(truth is not None and part == truth)
        out = {}
        for k, (c, ok, n) in stats.items():
            out[f"{k}_precision"] = ok / max(1, c)
            out[f"{k}_confident"] = c
            out[f"{k}_correct"] = ok
            out[f"{k}_targets"] = n
        out["confident_recall"] = (stats["spread"][1] + stats["crowded"][1]) / max(1, stats["spread"][2] + stats["crowded"][2])
        return out

    base = dict(shape.thresholds)
    crop_m = metrics({k: base[k] for k in ("reject_catalog_below", "uncertain_prob_below", "uncertain_margin_below")})
    best = None
    for reject in (0.10, 0.16, 0.22, 0.30, 0.40):
        for probu in (0.30, 0.40, 0.50, 0.60, 0.72, 0.82, 0.84, 0.86, 0.88, 0.90, 0.92, 0.94, 0.96, 0.98):
            for marginu in (0.04, 0.08, 0.12, 0.18, 0.26):
                th = {"reject_catalog_below": reject, "uncertain_prob_below": probu, "uncertain_margin_below": marginu}
                m = metrics(th)
                meets = m["spread_precision"] >= 0.90 and m["crowded_precision"] >= 0.85
                key = (int(meets), m["confident_recall"] if meets else (m["spread_precision"] + m["crowded_precision"]) / 2 + 0.1 * m["confident_recall"])
                if best is None or key > best[0]:
                    best = (key, th, m, meets)
    _, th, m, meets = best
    print(json.dumps({"crop_thresholds": base, "crop_thresholds_pipeline_metrics": crop_m, "chosen": th, "chosen_metrics": m, "meets": meets}, indent=1))
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    for f in Path(args.weights).iterdir():
        if f.is_file():
            shutil.copy2(f, out / f.name)
    cfg = json.loads((out / "config.json").read_text())
    cfg["thresholds_crop_validation"] = cfg["thresholds"]
    cfg["thresholds"] = dict(cfg["thresholds"]) | th | {"meets_targets": meets, "validation": m}
    cfg["thresholds_source"] = {
        "script": "eval/tune_pipeline_val.py",
        "data": "api/train.py held-out validation scenes (train sets only), full pipeline",
        "images": used,
        "max_side": args.max_side,
        "crop_thresholds_on_same_images": crop_m,
    }
    (out / "config.json").write_text(json.dumps(cfg, indent=2))
    print(f"wrote {out}/config.json")


if __name__ == "__main__":
    main()
