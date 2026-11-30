"""Stricter confident-answer thresholds for recog-v4, chosen on validation only.

Zero test images are read.

  capture  - capture pre-threshold records on the 150 validation scenes that the v12 tuning
             (the 120 stems in weights/recog-v3 thresholds_source) never used. These scenes are
             in the same held-out validation pool (`eval.tune_pipeline_val.validation_images`).
  select   - grid-search on the 120 tuning scenes only, under stricter per-group targets, then
             report the chosen setting on the 150 unused validation scenes as an independent
             check. Writes weights/recog-v4-strict/ (same heads, stricter thresholds) and
             evidence/recog-v4/val-strict.json.

Only the confident/uncertain decision changes: `reject_catalog_below` stays at the v12 value,
so the first guess, matched set and wrong_inventory_all are identical to recog-v4.
"""

from __future__ import annotations

import argparse
import copy
import itertools
import json
import pickle
import shutil
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from api.measure import min_projection_dims
from api.shape import OTHER, ShapeClassifier, load_parts
from eval.tune_pipeline_val import validation_images
from scripts.tune_v12_pipeline import capture_records

GROUPS = ["synth-bl/train-spread", "synth-bl/train-crowded", "synth/train-spread", "synth/train-crowded"]


def unused_val_map() -> dict[str, list[str]]:
    val = validation_images("catalog/classes-23.json", 2500, 8000, 1600, 0.28)
    used = json.loads((ROOT / "weights/recog-v3/config.json").read_text())["thresholds_source"]["images"]
    return {k: [s for _, s in items if s not in set(used.get(k, []))] for k, items in val.items()}


def prepare(records: list[dict[str, Any]], parts: dict[str, Any], fg: dict[str, Any]):
    rows = []
    for rec in records:
        for it in rec["items"]:
            q = it["pred"]
            fu = fr = False
            if fg.get("enabled") and it["has_scale"] and q.part in parts:
                a, l = min_projection_dims(parts[q.part])
                ar = it["area_studs"] / max(0.12, a)
                lr = it["long_studs"] / max(0.5, l)
                fu = ar < float(fg["uncertain_min_area_ratio"]) or lr < float(fg["uncertain_min_long_ratio"])
                fr = (
                    ar < float(fg["reject_min_area_ratio"])
                    or it["area_studs"] < float(fg["reject_abs_area_studs"])
                    or (bool(fg.get("reject_same_ring_small")) and it["inside_parent"] and it["area_studs"] <= float(fg.get("reject_same_ring_max_area", 1.15)))
                )
            rows.append((rec["group"], it["truth_41"], it["truth_23"], q, fu, fr))
    t41: dict[str, int] = defaultdict(int)
    t23: dict[str, int] = defaultdict(int)
    for rec in records:
        t41[rec["group"]] += rec["targets_41"]
        t23[rec["group"]] += rec["targets_23"]
    return rows, t41, t23


def evaluate(prepped, shape: ShapeClassifier, base_th: dict[str, Any], c41: set[str], c23: set[str], th: dict[str, Any], geo_min: float) -> dict[str, Any]:
    """Replays ShapeClassifier.finalize_predictions. Raising geometry_gate.min_score at runtime
    only changes `geometry_confident` (api/shape.py:700-707, 1102-1108), replayed here exactly."""
    rows, t41, t23 = prepped
    shape.thresholds = copy.deepcopy(base_th) | th
    preds = []
    for _g, _a, _b, q, fu, fr in rows:
        c = copy.copy(q)
        c.candidates = list(q.candidates)
        c.fragment_uncertain = fu
        c.fragment_reject = fr
        c.geometry_confident = bool(q.geometry_confident and q.geometry_score >= geo_min)
        preds.append(c)
    shape.finalize_predictions(preds)
    shape.thresholds = copy.deepcopy(base_th)
    out = {}
    for name, cls, ti, tg in (("m23", c23, 2, t23), ("m41", c41, 1, t41)):
        by: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
        for r, c in zip(rows, preds):
            truth = r[ti]
            part = c.part if c.part in cls else OTHER
            d = by[r[0]]
            if truth is not None:
                d["matched"] += 1
                d["top1"] += int(part == truth)
            if part != OTHER and (truth is None or part != truth):
                d["wrong_all"] += 1
            if (not c.uncertain) and part != OTHER:
                ok = truth is not None and part == truth
                d["conf"] += 1
                d["conf_ok"] += int(ok)
                d["wrong_conf"] += int(not ok)
        groups = {}
        for g in GROUPS:
            if g not in tg:
                continue
            d = by[g]
            groups[g] = {
                "targets": tg[g],
                "matched": d["matched"],
                "top1": round(d["top1"] / max(1, d["matched"]), 4),
                "conf": d["conf"],
                "conf_ok": d["conf_ok"],
                "conf_prec": round(d["conf_ok"] / max(1, d["conf"]), 4),
                "conf_rec": round(d["conf_ok"] / max(1, tg[g]), 4),
                "wrong_all": d["wrong_all"],
                "wrong_conf": d["wrong_conf"],
            }
        out[name] = {
            "groups": groups,
            "conf_recall": round(sum(v["conf_ok"] for v in groups.values()) / max(1, sum(tg.values())), 4),
            "min_spread_prec": min(v["conf_prec"] for k, v in groups.items() if "spread" in k),
            "min_crowded_prec": min(v["conf_prec"] for k, v in groups.items() if "crowded" in k),
        }
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["capture", "select"])
    ap.add_argument("--weights", default="weights/recog-v4")
    ap.add_argument("--capture-weights", default="weights/recog-v4-stage")
    ap.add_argument("--records", default=".tmp/tune-v12-records.pkl")
    ap.add_argument("--extra-records", default=".tmp/tune-v12-records-unused150.pkl")
    ap.add_argument("--crowded-target", type=float, default=0.92)
    ap.add_argument("--spread-target", type=float, default=0.94)
    ap.add_argument("--out", default="weights/recog-v4-strict")
    ap.add_argument("--report", default="evidence/recog-v4/val-strict.json")
    args = ap.parse_args()
    c41 = set(json.loads((ROOT / "catalog/classes-41.json").read_text())["classes"])
    c23 = set(json.loads((ROOT / "catalog/classes-23.json").read_text())["classes"])

    if args.mode == "capture":
        vm = unused_val_map()
        print("[strict] unused validation scenes:", {k: len(v) for k, v in vm.items()}, flush=True)
        records, _ = capture_records(args.capture_weights, c41, c23, 2048, val_map=vm)
        Path(args.extra_records).write_bytes(pickle.dumps(records))
        print(f"[strict] wrote {args.extra_records} ({len(records)} scenes)", flush=True)
        return

    parts = load_parts(ROOT)
    shape = ShapeClassifier(ROOT, weights=args.weights, device="cpu")
    shape.agreement_config["enabled"] = True
    base_th = copy.deepcopy(shape.thresholds)
    fg = dict(shape.fragment_guard_config)
    geo0 = float(shape.geometry_config.get("min_score", 0.5))
    tune = prepare(pickle.loads((ROOT / args.records).read_bytes()), parts, fg)
    extra_path = ROOT / args.extra_records
    extra = prepare(pickle.loads(extra_path.read_bytes()), parts, fg) if extra_path.exists() else None

    v12_tune = evaluate(tune, shape, base_th, c41, c23, {}, geo0)
    grid = []
    best = None
    for geo_min, probu, small_p, scale_u in itertools.product(
        (0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.93, 0.95, 0.97),
        (0.96, 0.97, 0.98, 0.985, 0.99, 0.993, 0.995, 0.997),
        (0.97, 0.98, 0.99, 0.995, 0.997, 0.999),
        (0.42, 0.3, 0.2, 0.15, 0.12, 0.1),
    ):
        if small_p < probu:
            continue
        th = {"uncertain_prob_below": probu, "uncertain_prob_below_small": small_p, "uncertain_scale_disagreement": scale_u}
        r = evaluate(tune, shape, base_th, c41, c23, th, geo_min)
        meets = all(
            r[m]["min_crowded_prec"] >= args.crowded_target and r[m]["min_spread_prec"] >= args.spread_target for m in ("m23", "m41")
        )
        slack = min(
            min(r[m]["min_crowded_prec"] - args.crowded_target, r[m]["min_spread_prec"] - args.spread_target) for m in ("m23", "m41")
        )
        recall = round(r["m41"]["conf_recall"] + 0.3 * r["m23"]["conf_recall"], 4)
        # meeting every group first, then confident recall; if nothing meets, closest to the targets
        score = (int(meets), recall if meets else round(slack, 4))
        grid.append({"geo_min": geo_min, "th": th, "meets": meets, "score": score[1],
                     "min23": [r["m23"]["min_spread_prec"], r["m23"]["min_crowded_prec"]],
                     "min41": [r["m41"]["min_spread_prec"], r["m41"]["min_crowded_prec"]]})
        if best is None or score > best[0]:
            best = (score, th, geo_min, r, meets)
    assert best is not None
    _, th, geo_min, res, meets = best
    report: dict[str, Any] = {
        "targets": {"crowded": args.crowded_target, "spread": args.spread_target, "applies_to": "every group, both 23- and 41-class scoring"},
        "selection_data": "120 v12 tuning validation scenes (" + args.records + ")",
        "fixed": {"reject_catalog_below": base_th.get("reject_catalog_below"), "uncertain_margin_below": base_th.get("uncertain_margin_below"), "fragment_guard": fg},
        "grid_size": len(grid),
        "meets": meets,
        "chosen": {"thresholds": th, "geometry_gate_min_score": geo_min},
        "tuning_120": {"v12": v12_tune, "strict": res},
    }
    if extra is not None:
        report["unused_150"] = {
            "data": args.extra_records,
            "v12": evaluate(extra, shape, base_th, c41, c23, {}, geo0),
            "strict": evaluate(extra, shape, base_th, c41, c23, th, geo_min),
        }
    report["frontier_meeting_targets"] = sorted([g for g in grid if g["meets"]], key=lambda g: -g["score"])[:15]
    out = ROOT / args.out
    out.mkdir(parents=True, exist_ok=True)
    src = ROOT / args.weights
    for f in src.iterdir():
        if f.is_file() and f.name != "config.json":
            shutil.copy2(f, out / f.name)
    cfg = json.loads((src / "config.json").read_text())
    cfg["thresholds"] = dict(cfg["thresholds"]) | th | {"validation_v12_strict": {k: report[k] for k in ("targets", "chosen", "tuning_120") } | ({"unused_150": report["unused_150"]} if "unused_150" in report else {})}
    cfg["geometry_gate"] = dict(cfg["geometry_gate"]) | {"min_score": geo_min}
    cfg["thresholds_source"] = dict(cfg.get("thresholds_source", {})) | {"strict_script": "scripts/tune_v12_strict.py"}
    (out / "config.json").write_text(json.dumps(cfg, indent=2) + "\n")
    rp = ROOT / args.report
    rp.parent.mkdir(parents=True, exist_ok=True)
    rp.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({"meets": meets, "chosen": report["chosen"], "strict_120": {m: {g: (v["conf_ok"], v["conf"], v["conf_prec"]) for g, v in res[m]["groups"].items()} for m in ("m23", "m41")}}, indent=1))
    if extra is not None:
        for tag in ("v12", "strict"):
            r = report["unused_150"][tag]
            print(tag, "unused150", {m: {g: (v["conf_ok"], v["conf"], v["conf_prec"]) for g, v in r[m]["groups"].items()} for m in ("m23", "m41")})


if __name__ == "__main__":
    main()
