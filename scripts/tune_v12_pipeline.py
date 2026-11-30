"""Capture pre-threshold predictions on the 120 held-out validation scenes, ablate
fragment-suppression rules, and tune pipeline thresholds so ALL FOUR validation
groups individually achieve confident_precision >= 85% (spread >= 90%).

Zero test images are read.
"""

from __future__ import annotations

import argparse
import copy
import json
import pickle
import shutil
import sys
import time
from collections import defaultdict
from pathlib import Path
from typing import Any

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from api.measure import min_projection_dims
from api.segment import BrickSegmenter
from api.shape import OTHER, ShapeClassifier, load_parts
from eval.run_eval import _seg_cached, build_gt, match_detections, prepare_upload


def capture_records(weights_dir: str, classes_41: set[str], classes_23: set[str], max_side: int, val_map: dict[str, list[str]] | None = None) -> tuple[list[dict[str, Any]], dict[str, list[str]]]:
    if val_map is None:
        v3_cfg = json.loads((ROOT / "weights/recog-v3/config.json").read_text(encoding="utf-8"))
        val_map = v3_cfg["thresholds_source"]["images"]
    parts = load_parts(ROOT)
    gt_parts_41 = {k: v for k, v in parts.items() if k in classes_41}
    shape = ShapeClassifier(ROOT, weights=weights_dir)
    seg_cfg = dict(getattr(shape, "segmentation_config", {}) or {})
    seg = BrickSegmenter(
        remove_shadows=bool(seg_cfg.get("remove_shadows", False)),
        merge_fragments=bool(seg_cfg.get("merge_fragments", False)),
        contour_config=seg_cfg.get("contour_config"),
    )
    # Ensure fragment guard doesn't filter during capture; we record raw measurements instead
    shape.fragment_guard_config = {"enabled": False}

    records: list[dict[str, Any]] = []
    t0 = time.perf_counter()
    for group_key, stems in val_map.items():
        root_name, subset = group_key.split("/")
        sd = ROOT / "data" / root_name / subset
        kind = "spread" if "spread" in subset else "crowded"
        for idx, stem in enumerate(stems, 1):
            img = prepare_upload(Image.open(sd / "img" / f"{stem}.jpg").convert("RGB"), max_side)
            res, hit = _seg_cached(img, seg)
            dets = res.detections

            orig_fin = shape.finalize_predictions
            captured: dict[str, Any] = {}

            def hook(preds, _orig=orig_fin):
                captured["preds"] = copy.deepcopy(preds)
                _orig(preds)

            shape.finalize_predictions = hook
            info = shape.classify_detections(img, dets)
            shape.finalize_predictions = orig_fin

            scene = {
                "meta_path": sd / "meta" / f"{stem}.json",
                "inst": sd / "inst" / f"{stem}.png",
                "subset": "test-spread" if kind == "spread" else "test-crowded",
            }
            labels, infos = build_gt(scene, gt_parts_41, img.size)
            matches, _ = match_detections(dets, labels, infos)
            valid = [i for i, d in enumerate(dets) if "shape" in d]
            targets_41 = sum(1 for g in infos if g["target"])
            targets_23 = sum(1 for g in infos if g["target"] and str(g["part"]) in classes_23)
            meas_info = info.get("measurement") or {}
            s0 = float(meas_info.get("s0", 0.0)) if meas_info.get("reliable") else 0.0
            ax = float(meas_info.get("ax", 0.0)) if meas_info.get("perspective_used") else 0.0
            ay = float(meas_info.get("ay", 0.0)) if meas_info.get("perspective_used") else 0.0

            items = []
            for j, di in enumerate(valid):
                det = dets[di]
                gi = matches.get(di)
                truth_41 = str(infos[gi]["part"]) if (gi is not None and infos[gi]["target"]) else None
                truth_23 = truth_41 if (truth_41 in classes_23) else None
                bx, by, bw, bh = det["bbox"]
                local_s = 0.0
                if s0 > 1e-6:
                    nx = (bx + bw * 0.5) / max(1.0, float(img.width)) - 0.5
                    ny = (by + bh * 0.5) / max(1.0, float(img.height)) - 0.5
                    local_s = max(0.55 * s0, min(1.65 * s0, s0 + ax * nx + ay * ny))
                area_studs = float(det["area"]) / (local_s * local_s) if local_s > 1e-6 else 0.0
                long_studs = float(max(bw, bh)) / local_s if local_s > 1e-6 else 0.0
                pred = captured["preds"][j]
                items.append(
                    {
                        "pred": pred,
                        "truth_41": truth_41,
                        "truth_23": truth_23,
                        "area_studs": area_studs,
                        "long_studs": long_studs,
                        "has_scale": local_s > 1e-6,
                        "inside_parent": bool(det.get("feature", {}).get("inside_same_colour_parent", False)),
                    }
                )
            records.append(
                {
                    "group": group_key,
                    "kind": kind,
                    "stem": stem,
                    "targets_41": targets_41,
                    "targets_23": targets_23,
                    "items": items,
                }
            )
            if idx % 10 == 0 or idx == len(stems):
                print(f"[tune-v12] {group_key} {idx}/{len(stems)} cached={hit} ({time.perf_counter()-t0:.1f}s)", flush=True)
    return records, val_map


def eval_config(
    records: list[dict[str, Any]],
    shape: ShapeClassifier,
    parts: dict[str, dict[str, Any]],
    classes_41: set[str],
    classes_23: set[str],
    th: dict[str, Any],
    frag_cfg: dict[str, Any],
) -> dict[str, Any]:
    shape.thresholds.update(th)
    shape.fragment_guard_config = dict(frag_cfg)
    frag_on = bool(frag_cfg.get("enabled", False))
    unc_a = float(frag_cfg.get("uncertain_min_area_ratio", 0.58))
    unc_l = float(frag_cfg.get("uncertain_min_long_ratio", 0.65))
    rej_a = frag_cfg.get("reject_min_area_ratio")
    rej_abs = frag_cfg.get("reject_abs_area_studs")
    rej_ring = bool(frag_cfg.get("reject_same_ring_small", False))
    rej_ring_a = float(frag_cfg.get("reject_same_ring_max_area", 1.15))

    all_preds = []
    meta_flat = []
    targets41 = defaultdict(int)
    targets23 = defaultdict(int)
    for rec in records:
        g = rec["group"]
        targets41[g] += rec["targets_41"]
        targets23[g] += rec["targets_23"]
        for it in rec["items"]:
            q = copy.copy(it["pred"])
            q.fragment_uncertain = False
            q.fragment_reject = False
            if frag_on and it["has_scale"] and q.part in parts:
                min_a, min_l = min_projection_dims(parts[q.part])
                ar = it["area_studs"] / max(0.12, min_a)
                lr = it["long_studs"] / max(0.5, min_l)
                if ar < unc_a or lr < unc_l:
                    q.fragment_uncertain = True
                if rej_a is not None and ar < float(rej_a):
                    q.fragment_reject = True
                if rej_abs is not None and it["area_studs"] < float(rej_abs):
                    q.fragment_reject = True
                if rej_ring and it["inside_parent"] and it["area_studs"] <= rej_ring_a:
                    q.fragment_reject = True
            all_preds.append(q)
            meta_flat.append((g, it["truth_41"], it["truth_23"]))

    shape.finalize_predictions(all_preds)

    def summarize(target_set: set[str], truth_idx: int, tgts: dict[str, int]) -> dict[str, Any]:
        by_g: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
        for q, (g, t41, t23) in zip(all_preds, meta_flat):
            truth = t41 if truth_idx == 41 else t23
            part = q.part if q.part in target_set else OTHER
            d = by_g[g]
            if truth is not None:
                d["matched"] += 1
                if part == truth:
                    d["top1_ok"] += 1
            if part != OTHER:
                if truth is None or part != truth:
                    d["wrong_all"] += 1
            if (not q.uncertain) and part != OTHER:
                d["conf"] += 1
                if truth is not None and part == truth:
                    d["conf_ok"] += 1
                else:
                    d["wrong_conf"] += 1
        out_g = {}
        tot_conf_ok = tot_tgts = tot_wrong_all = tot_wrong_conf = 0
        for g in sorted(tgts):
            d = by_g[g]
            c = d["conf"]
            ok = d["conf_ok"]
            m = d["matched"]
            t = tgts[g]
            tot_conf_ok += ok
            tot_tgts += t
            tot_wrong_all += d["wrong_all"]
            tot_wrong_conf += d["wrong_conf"]
            out_g[g] = {
                "targets": t,
                "matched": m,
                "top1": round(d["top1_ok"] / max(1, m), 4),
                "conf": c,
                "conf_ok": ok,
                "conf_prec": round(ok / max(1, c), 4),
                "conf_rec": round(ok / max(1, t), 4),
                "wrong_all": d["wrong_all"],
                "wrong_conf": d["wrong_conf"],
            }
        return {
            "groups": out_g,
            "conf_recall": round(tot_conf_ok / max(1, tot_tgts), 4),
            "wrong_all": tot_wrong_all,
            "wrong_conf": tot_wrong_conf,
            "min_group_prec": min(v["conf_prec"] for v in out_g.values()),
            "min_spread_prec": min(v["conf_prec"] for k, v in out_g.items() if "spread" in k),
            "min_crowded_prec": min(v["conf_prec"] for k, v in out_g.items() if "crowded" in k),
        }

    return {
        "m41": summarize(classes_41, 41, targets41),
        "m23": summarize(classes_23, 23, targets23),
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--weights", default="weights/recog-v4-stage")
    ap.add_argument("--classes", default="catalog/classes-41.json")
    ap.add_argument("--out", default="weights/recog-v4")
    ap.add_argument("--records", default=".tmp/tune-v12-records.pkl")
    ap.add_argument("--force-capture", action="store_true")
    ap.add_argument("--max-side", type=int, default=2048)
    ap.add_argument("--report", default="evidence/recog-v4/val-ablation.json")
    args = ap.parse_args()

    classes_41 = set(json.loads((ROOT / args.classes).read_text(encoding="utf-8"))["classes"])
    classes_23 = set(json.loads((ROOT / "catalog/classes-23.json").read_text(encoding="utf-8"))["classes"])
    parts = load_parts(ROOT)
    rec_path = ROOT / args.records
    v3_cfg = json.loads((ROOT / "weights/recog-v3/config.json").read_text(encoding="utf-8"))
    val_map = v3_cfg["thresholds_source"]["images"]
    if rec_path.exists() and not args.force_capture:
        print(f"[tune-v12] loading cached records from {rec_path}", flush=True)
        records = pickle.loads(rec_path.read_bytes())
    else:
        records, val_map = capture_records(args.weights, classes_41, classes_23, args.max_side)
        rec_path.parent.mkdir(parents=True, exist_ok=True)
        rec_path.write_bytes(pickle.dumps(records))

    shape = ShapeClassifier(ROOT, weights=args.weights, device="cpu")
    shape.agreement_config["enabled"] = True

    # Step A: Ablate fragment_guard options at fixed v3 thresholds first
    base_th = {
        "reject_catalog_below": 0.10,
        "other_wins_margin": 0.0,
        "uncertain_prob_below": 0.93,
        "uncertain_margin_below": 0.02,
        "uncertain_prob_below_agree": None,
        "uncertain_prob_below_small": 0.97,
    }
    frag_variants = [
        ("none", {"enabled": False}),
        ("unc_only_0.55", {"enabled": True, "uncertain_min_area_ratio": 0.55, "uncertain_min_long_ratio": 0.62}),
        ("unc_0.58_rej_0.35", {"enabled": True, "uncertain_min_area_ratio": 0.58, "uncertain_min_long_ratio": 0.65, "reject_min_area_ratio": 0.35, "reject_abs_area_studs": 0.28}),
        ("unc_0.60_rej_0.40_ring", {"enabled": True, "uncertain_min_area_ratio": 0.60, "uncertain_min_long_ratio": 0.68, "reject_min_area_ratio": 0.40, "reject_abs_area_studs": 0.32, "reject_same_ring_small": True}),
        ("unc_0.60_rej_0.42_small0.22", {"enabled": True, "uncertain_min_area_ratio": 0.60, "uncertain_min_long_ratio": 0.68, "reject_min_area_ratio": 0.42, "reject_abs_area_studs": 0.32, "small_part_reject_below": 0.22}),
        ("unc_0.60_rej_0.42_small0.30", {"enabled": True, "uncertain_min_area_ratio": 0.60, "uncertain_min_long_ratio": 0.68, "reject_min_area_ratio": 0.42, "reject_abs_area_studs": 0.32, "small_part_reject_below": 0.30}),
    ]
    ablations = []
    print("\n=== FRAGMENT GUARD ABLATION (at base v3 thresholds) ===", flush=True)
    for name, fcfg in frag_variants:
        res = eval_config(records, shape, parts, classes_41, classes_23, base_th, fcfg)
        ablations.append({"name": name, "fragment_guard": fcfg, "result": res})
        m23 = res["m23"]
        m41 = res["m41"]
        blc23 = m23["groups"]["synth-bl/train-crowded"]
        tjc23 = m23["groups"]["synth/train-crowded"]
        print(
            f"  {name:28s} | 23cls bl-c: top1={100*blc23['top1']:.1f}% wrong_all={blc23['wrong_all']} conf_prec={100*blc23['conf_prec']:.1f}% | "
            f"tj-c prec={100*tjc23['conf_prec']:.1f}% | 41cls min_prec={100*m41['min_group_prec']:.1f}% conf_rec={100*m41['conf_recall']:.1f}%",
            flush=True,
        )

    # Step B: Grid-search thresholds + best fragment guard enforcing ALL FOUR groups: crowded >= 86%, spread >= 90%, on BOTH 41-class & 23-class
    base_bls_top1 = ablations[0]["result"]["m23"]["groups"]["synth-bl/train-spread"]["top1"]
    base_blc_top1 = ablations[0]["result"]["m23"]["groups"]["synth-bl/train-crowded"]["top1"]
    best = None
    chosen_frag_candidates = [v[1] for v in frag_variants[:5]]
    for fcfg in chosen_frag_candidates:
        for reject in (0.10, 0.14, 0.18, 0.22):
            for probu in (0.86, 0.88, 0.90, 0.91, 0.92, 0.93, 0.94, 0.95, 0.96):
                for marginu in (0.02, 0.04, 0.08):
                    for small_p in (None, 0.96, 0.97, 0.98, 0.99):
                        if small_p is not None and small_p <= probu:
                            continue
                        th = {
                            "reject_catalog_below": reject,
                            "other_wins_margin": 0.0,
                            "uncertain_prob_below": probu,
                            "uncertain_margin_below": marginu,
                            "uncertain_prob_below_agree": None,
                            "uncertain_prob_below_small": small_p,
                        }
                        res = eval_config(records, shape, parts, classes_41, classes_23, th, fcfg)
                        m41, m23 = res["m41"], res["m23"]
                        # Require all 4 validation groups >= 86% (spread >= 90%) on both 41-class and 23-class
                        meets = (
                            m41["min_spread_prec"] >= 0.90
                            and m41["min_crowded_prec"] >= 0.86
                            and m23["min_spread_prec"] >= 0.90
                            and m23["min_crowded_prec"] >= 0.86
                            and m23["groups"]["synth-bl/train-spread"]["top1"] >= base_bls_top1 - 0.004
                            and m23["groups"]["synth-bl/train-crowded"]["top1"] >= base_blc_top1 - 0.004
                        )
                        blc_wrong = m23["groups"]["synth-bl/train-crowded"]["wrong_all"]
                        # Prefer meeting all precision bars, then high confident recall, with tie-break favoring lower bl-c wrong_all
                        score = (
                            int(meets),
                            round(m41["conf_recall"], 4) + 0.3 * round(m23["conf_recall"], 4) - 0.0002 * blc_wrong,
                        )
                        if best is None or score > best[0]:
                            best = (score, th, fcfg, res, meets)

    assert best is not None
    _, best_th, best_fcfg, best_res, meets = best
    print("\n=== CHOSEN CONFIG ===", flush=True)
    print(json.dumps({"meets": meets, "thresholds": best_th, "fragment_guard": best_fcfg, "metrics": best_res}, indent=2), flush=True)

    out_dir = ROOT / args.out
    out_dir.mkdir(parents=True, exist_ok=True)
    for f in (ROOT / args.weights).iterdir():
        if f.is_file():
            shutil.copy2(f, out_dir / f.name)
    cfg = json.loads((out_dir / "config.json").read_text(encoding="utf-8"))
    cfg["thresholds"] = dict(cfg.get("thresholds", {})) | best_th | {"meets_targets": meets, "validation_v12": best_res}
    cfg["fragment_guard"] = best_fcfg
    cfg["agreement_confident"] = {"enabled": True}
    cfg["thresholds_source"] = {
        "script": "scripts/tune_v12_pipeline.py",
        "data": "120 held-out validation scenes (same stems as recog-v3), full pipeline",
        "images": val_map,
        "max_side": args.max_side,
    }
    (out_dir / "config.json").write_text(json.dumps(cfg, indent=2) + "\n", encoding="utf-8")

    rep_path = ROOT / args.report
    rep_path.parent.mkdir(parents=True, exist_ok=True)
    rep_path.write_text(
        json.dumps({"ablations": ablations, "chosen": {"meets": meets, "thresholds": best_th, "fragment_guard": best_fcfg, "metrics": best_res}}, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"[tune-v12] wrote {out_dir}/config.json and {rep_path}", flush=True)


if __name__ == "__main__":
    main()
