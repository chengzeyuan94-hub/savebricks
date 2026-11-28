"""Paired, local-only regression on the supplied upload and two reviewed household views.

Only numerical results and detection IDs are exported. Use the released operating mode,
chosen on synthetic validation before unblinding these photos.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from api.colour import ColourMatcher
from api.foreground_pipeline import MODES, classify_foreground, policy_options
from api.segment import BrickSegmenter
from api.shape import ShapeClassifier


def batch_candidate(det):
    choices = det.get("candidates") or []
    return bool(choices and choices[0]["part"] != "other" and choices[0]["score"] >= .05)


def floor_counts(detections, floor_ids):
    floor = [d for d in detections if d["id"] in floor_ids]
    return {"detections": len(detections), "floor": len(floor),
            "batch_floor": sum(batch_candidate(d) and d["uncertain"] for d in floor),
            "first_guess_floor": sum(batch_candidate(d) for d in floor),
            "confident_floor": sum(not d["uncertain"] for d in floor),
            "floor_ids": [d["id"] for d in floor]}


def polygon_hash(det):
    return hashlib.sha256(json.dumps(det["polygon"], separators=(",", ":")).encode()).hexdigest()


def run(args, segment=None):
    segment = segment or BrickSegmenter().segment
    classifier = ShapeClassifier(str(ROOT), weights=ROOT / "api/artifacts")
    colours = ColourMatcher(ROOT)
    options = policy_options(args.mode, ROOT)
    reports = {}
    home = json.loads((ROOT / "evidence/recog-background/home-floor-labels.json").read_text())
    for stem, path, record in [("xhs", args.xhs_image, None)] + [
        (r["photo"], args.home_dir / (r["photo"] + ".jpg"), r) for r in home["photos"]
    ]:
        with Image.open(path) as source:
            image = ImageOps.exif_transpose(source).convert("RGB") if record else source.convert("RGB")
        if record:
            if hashlib.sha256(path.read_bytes()).hexdigest() != record["originalSha256"]:
                raise ValueError("Household original differs: " + stem)
            image.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
        seg = segment(image)
        baseline = classify_foreground(image, seg, classifier, colours, use_gate=False, head=None)
        old = baseline["detections"]
        if record:
            hashes = {d["id"]: polygon_hash(d) for d in old}
            if len(old) != record["baselineCandidates"] or any(hashes.get(k) != v for k, v in record["floorPolygonsSha256"].items()):
                raise ValueError("Reviewed proposal geometry differs: " + stem)
            groups = {"manual": set(record["floorIds"]), "ambiguous": set(record["ambiguousIds"])}
        else:
            original = json.loads(args.xhs_baseline.read_text())["detections"]
            if len(original) != len(old) or any(any(a.get(k) != b.get(k) for k in a) for a, b in zip(original, old)):
                raise ValueError("Cannot pair this model with the saved phone response")
            oracle = json.loads(args.xhs_oracle.read_text())
            if oracle["image_sha256"] != hashlib.sha256(path.read_bytes()).hexdigest():
                raise ValueError("Floor reference belongs to a different upload")
            visual = json.loads((ROOT / "evidence/recog-background/xhs-manual-labels.json").read_text())
            if oracle["response_sha256"] != hashlib.sha256(args.xhs_baseline.read_bytes()).hexdigest() or any(
                visual[k] != oracle[k] for k in ("image_sha256", "response_sha256")
            ):
                raise ValueError("Visual and RGB references must describe the identical saved response")
            groups = {"fixed_colour_proxy": set(oracle["floor_ids"]), "manual": set(visual["floor_ids"]),
                      "ambiguous": set(visual["ambiguous_ids"]),
                      "other_background": set(visual["other_background_ids"])}
            if args.reconstructions and args.reconstructions.is_file():
                audit = json.loads(args.reconstructions.read_text())
                reconstructions = audit.get("all_possible_sets", audit["possible_sets"])
                for index, case in enumerate(reconstructions, 1):
                    ids = set(case["floor_ids"])
                    ref = floor_counts(old, ids)
                    batch_ids = {d["id"] for d in old if d["id"] in ids and d["uncertain"] and batch_candidate(d)}
                    if ref["floor"] != len(ids) or batch_ids != set(case["ui_batch_ids"]):
                        raise ValueError("Reconstructed floor IDs disagree with the baseline response")
                    groups[f"reported_proxy_reconstruction_{index}"] = ids
            if args.reported_ids:
                ids = set(json.loads(args.reported_ids.read_text()))
                counts = floor_counts(old, ids)
                if (counts["floor"] != 25 or len(ids) != 25 or counts["batch_floor"] != 16
                        or not {"d117", "d155", "d233"} <= ids):
                    raise ValueError("Original IDs must match the reported 25/16 and all three named proposals")
                groups["original_ids"] = ids
        # ColourMatcher stores per-call features on the proposals. New dicts avoid
        # carrying optional classifications and colour flags from the baseline.
        for det in seg.detections:
            for key in list(det):
                if key == "shape" or key.startswith("colour") or key == "background_risk":
                    del det[key]
        candidate = classify_foreground(image, seg, classifier, colours, **options)
        new = candidate["detections"]
        reports[stem] = {"size": list(image.size), "quality": candidate["quality"],
                         "quality_reasons": candidate["quality_reasons"], "pixels_per_stud": candidate["pixels_per_stud"],
                         "pixel_scale_source": candidate["pixel_scale_source"],
                         "individual_review": sum(d["background_risk"] for d in new),
                         "counts": {k: {"before": floor_counts(old, ids), "after": floor_counts(new, ids)}
                                    for k, ids in groups.items()}}
        if not record:
            retained = {d["id"]: d for d in new}
            reports[stem]["reviewed_brick_proposals"] = {
                "before": len(visual["brick_ids"]), "after": sum(i in retained for i in visual["brick_ids"])
            }
            # These identifier lists let other fixed floor-colour definitions be audited
            # without redistributing pixels, polygons or the private original response.
            reports[stem]["proposal_disposition"] = {
                "rejected": [d["id"] for d in old if d["id"] not in retained],
                "before_batch": [d["id"] for d in old if d["uncertain"] and batch_candidate(d)],
                "after_batch": [d["id"] for d in new if d["uncertain"] and batch_candidate(d)],
                "after_confident": [d["id"] for d in new if not d["uncertain"]],
            }
            reports[stem]["reported_examples"] = {
                i: ("rejected" if i not in retained else "single_review" if retained[i]["background_risk"] else "retained")
                for i in ("d117", "d155", "d233")
            }
    return {"mode": args.mode, "images": reports}


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--mode", choices=MODES, required=True)
    ap.add_argument("--xhs-image", type=Path, default=ROOT / ".tmp/xhs/pile.jpg")
    ap.add_argument("--xhs-baseline", type=Path, default=ROOT / ".tmp/xhs/pile.json")
    ap.add_argument("--xhs-oracle", type=Path, default=ROOT / "evidence/recog-background/xhs-baseline-oracle.json")
    ap.add_argument("--reported-ids", type=Path)
    ap.add_argument("--reconstructions", type=Path, default=ROOT / "evidence/recog-background/floor-baseline-reconstruction.json")
    ap.add_argument("--home-dir", type=Path, default=ROOT / "data/real-home/img")
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args()
    args.out.write_text(json.dumps(run(args), indent=2) + "\n")
