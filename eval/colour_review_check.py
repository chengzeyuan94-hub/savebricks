"""Paired cost/benefit of a review-only rule on the frozen SAM validation cache."""
from __future__ import annotations

import argparse
import json
import pickle
import sys
import time
from types import SimpleNamespace
from collections import Counter
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from api.colour import ColourMatcher
from api.colour_review import flag_colour_review
from api.detection_payload import public_detection
from api.foreground_pipeline import classify_foreground, policy_options
from api.shape import ShapeClassifier, load_parts
from eval.background_guard import counters, crop_key, image_inputs, rows_for, unpack
from eval.background_real import batch_candidate
from eval.run_eval import match_detections


def check(args):
    classes = set(json.loads((ROOT / "catalog/classes-23.json").read_text())["classes"])
    parts = {k: v for k, v in load_parts(ROOT).items() if k in classes}
    shape = ShapeClassifier(str(ROOT), weights=ROOT / "api/artifacts")
    colours = ColourMatcher(ROOT)
    opts = policy_options(args.mode, ROOT)
    results = []
    for group, scene, stem in rows_for(args.partition, args.challenge):
        key = group.replace("/", "-") + "_" + stem
        baseline_path = args.cache / f"{key}_{args.mode}.json"
        if args.wait:
            while not baseline_path.exists():
                time.sleep(1)
        original = json.loads(baseline_path.read_text())["after"]
        file = pickle.loads((args.cache / f"{key}.pkl").read_bytes())
        row = {"group": group, "image": stem, "base": original}
        image, labels, infos = image_inputs(scene, stem, parts)
        proposals = [unpack(d) for d in file["dets"]]
        def cached_embeddings(crops):
            return np.stack([file["embeds"][crop_key(c)] for c in crops])
        shape.embed_crops = cached_embeddings
        seg = SimpleNamespace(detections=proposals, elapsed_s=0., crowded=False, settings={})
        payload = classify_foreground(image, seg, shape, colours, **opts)
        public = {d["id"]: d for d in payload["detections"]}
        kept = [d for d in proposals if d["id"] in public]
        for d in kept:
            d["_public"] = public[d["id"]]
        if dict(counters(kept, labels, infos, classes)) != original:
            raise ValueError(f"Frozen base does not match paired report for {key}")
        ids = [d["id"] for d in kept]
        reviewed, _ = flag_colour_review(image, proposals, kept)
        if ids != [d["id"] for d in reviewed]:
            raise ValueError("A review-only rule changed proposal IDs")
        matches, _ = match_detections(kept, labels, infos)
        cost = Counter(matched=0, previously_batch=0, newly_manual_batch=0, previously_confident_correct=0,
                       newly_manual_correct=0)
        changed = 0
        for i, det in enumerate(kept):
            old = det["_public"]
            new = public_detection(det)
            changed += int(new["background_risk"] and not old["background_risk"])
            det["_public"] = new
            if i not in matches or not infos[matches[i]]["target"]:
                continue
            cost["matched"] += 1
            if old["uncertain"] and batch_candidate(old):
                cost["previously_batch"] += 1
                cost["newly_manual_batch"] += int(not batch_candidate(new))
            if not old["uncertain"] and old["part"] == infos[matches[i]]["part"]:
                cost["previously_confident_correct"] += 1
                cost["newly_manual_correct"] += int(new["uncertain"])
        after = dict(counters(kept, labels, infos, classes))
        for name in ("gt", "matched", "detections", "wrong_conf", "background_fp"):
            if after[name] != original[name]:
                raise ValueError(f"Post-classification review changed {name} on {key}")
        if after["batch_background_fp"] > original["batch_background_fp"] or cost["newly_manual_correct"]:
            raise ValueError("Review unexpectedly changed confident or batch safety outcomes")
        row.update(after=after, cost=dict(cost), changed=changed)
        results.append(row)
    totals = {}
    for key in ("base", "after", "cost"):
        counts = Counter()
        for row in results:
            counts.update(row[key])
        totals[key] = dict(counts)
    return {"mode": args.mode, "partition": args.partition, "totals": totals, "rows": results}


def release_selection(directory):
    def read(name):
        return json.loads((directory / name).read_text())
    main = read("paired-validation.json")
    mode = main["selected"]
    dev = read("colour-review-calibration.json")
    data = {name: read(f"colour-review-{name}.json") for name in ("surfaces", "dense", "legacy")}
    summary = {}
    for name, size in (("surfaces", 21), ("dense", 6), ("legacy", 270)):
        result = data[name]
        if result["mode"] != mode or len({(r["group"], r["image"]) for r in result["rows"]}) != size:
            raise ValueError("Incomplete or incompatible paired colour-review evaluation: " + name)
        base_group = {"surfaces": "surfaces", "dense": "dense-surfaces"}.get(name)
        base_counts = result["totals"]["base"]
        if base_group:
            expected = main["modes"][mode]["domains"][base_group]["after"]
        else:
            expected = Counter()
            for domain in ("synth", "synth-bl"):
                expected.update(main["modes"][mode]["domains"][domain]["after"])
        if base_counts != dict(expected):
            raise ValueError("Colour-review comparison used a different base: " + name)
        summary[name] = result["totals"]
    saved = lambda r: r["base"]["batch_background_fp"] - r["after"]["batch_background_fp"]
    checks = {
        "independent_calibration_and_holdout": dev["development"]["passed"] and dev["holdout"]["passed"],
        "two_or_more_additional_ordinary_batch_backgrounds_blocked": saved(summary["surfaces"]) >= 2,
        "no_scene_has_more_batch_backgrounds": all(saved(r) >= 0 for d in data.values() for r in d["rows"]),
        "matched_batch_targets_newly_manual_at_most_15_percent_in_each_challenge": all(
            summary[n]["cost"]["newly_manual_batch"] <= .15 * summary[n]["cost"]["previously_batch"] for n in ("surfaces", "dense")),
        "all_previously_confident_correct_still_confident": all(v["cost"]["newly_manual_correct"] == 0 for v in summary.values()),
        "all_scenes_preserve_recall_and_wrong_conf": all(
            all(r["base"][k] == r["after"][k] for k in ("matched", "gt", "wrong_conf", "detections", "background_fp"))
            for d in data.values() for r in d["rows"])
    }
    return {"base": mode, "selected": mode + "-colour-review" if all(checks.values()) else mode,
            "checks": checks, "totals": summary}


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--select-from":
        directory = Path(sys.argv[2])
        (directory / "release-selection.json").write_text(json.dumps(release_selection(directory), indent=2) + "\n")
        sys.exit(0)
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--mode", required=True)
    p.add_argument("--cache", type=Path, required=True)
    p.add_argument("--partition", choices=("legacy", "challenge"), required=True)
    p.add_argument("--challenge", type=Path)
    p.add_argument("--wait", action="store_true", help="wait for the paired base scores")
    p.add_argument("--out", type=Path, required=True)
    args = p.parse_args()
    args.out.write_text(json.dumps(check(args), indent=2) + "\n")
