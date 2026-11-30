"""v12 part 2 report helpers: test-set summary tables, 41-class per-class stats, paired McNemar.

Usage:
  python scripts/v12_part2_report.py summary  <label>=<result.json> ...
  python scripts/v12_part2_report.py perclass <details.jsonl> ... [--classes-new catalog/classes-41.json --base catalog/classes-23.json]
  python scripts/v12_part2_report.py pair --old <v11 details.jsonl> --new <v12 details.jsonl> --subset test-crowded

Pairing: v12 details carry `gt_index`; older details (v11 bl-v3 / tj-v3) do not, so a v11 row
is matched by (image, true part, visible_frac, pose) when that key is unique in both files,
otherwise by (image, true, visible_frac, pose, iou, area) when the masks are identical.
Rows that cannot be paired are reported, not guessed.
"""

from __future__ import annotations

import argparse
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

SUBSETS = ("test-spread", "test-crowded")


def summary(args: argparse.Namespace) -> None:
    out = []
    for spec in args.items:
        label, path = spec.split("=", 1)
        d = json.loads(Path(path).read_text())
        for s in SUBSETS:
            r = d["subsets"][s]
            raw = r["raw"]
            out.append(
                {
                    "config": label,
                    "subset": s,
                    "images": r["images"],
                    "top1": round(r["shape_top1_matched"], 4),
                    "hits": raw["shape_top1_hits"],
                    "matched": raw["matched_total"],
                    "det_recall": round(r["detection_recall"], 4),
                    "wrong_all": r["wrong_inventory_all"],
                    "wrong_fp_catalogue": raw["counted_false_positives"],
                    "wrong_matched_catalogue": raw["matched_wrong_catalogue"],
                    "conf_prec": round(r["confident_precision"], 4),
                    "conf_correct": r["confident_correct"],
                    "conf_total": r["confident_total"],
                    "wrong_conf": r["wrong_inventory_confident"],
                    "conf_correct_inv_rate": round(r["confident_correct_inventory_rate"], 4),
                    "s_per_image": round(r["seconds_per_image_mean"], 2),
                    "seg_s": round(r["timings_mean"]["segment_s"], 2),
                    "cls_s": round(r["timings_mean"]["classify_s"], 2),
                    "seg_cached": sum(1 for p in r.get("per_image", []) if p["timings"].get("segment_cached")),
                    "file": path,
                }
            )
    print(json.dumps(out, indent=1))


def perclass(args: argparse.Namespace) -> None:
    base = set(json.loads(Path(args.base).read_text())["classes"])
    full = json.loads(Path(args.classes_new).read_text())["classes"]
    new = [c for c in full if c not in base]
    res = {}
    for path in args.details:
        rows = [json.loads(line) for line in Path(path).read_text().splitlines() if line.strip()]
        per = defaultdict(Counter)
        for r in rows:
            t, p = r["true"], r["predicted"]
            per[t]["n"] += 1
            per[t]["hit"] += int(p == t)
            if r["confident"]:
                per[p]["conf_total"] += 1
                per[p]["conf_correct"] += int(p == t)
        res[path] = {c: dict(per.get(c, Counter())) for c in new}
    table = []
    for c in new:
        n = sum(res[p][c].get("n", 0) for p in res)
        hit = sum(res[p][c].get("hit", 0) for p in res)
        ct = sum(res[p][c].get("conf_total", 0) for p in res)
        cc = sum(res[p][c].get("conf_correct", 0) for p in res)
        row = {"class": c, "n": n, "hit": hit, "top1": round(hit / n, 4) if n else None, "conf_correct": cc, "conf_total": ct, "conf_prec": round(cc / ct, 4) if ct else None, "low_sample": ct < 20}
        for p in res:
            v = res[p][c]
            row[Path(p).stem] = f"n={v.get('n', 0)} hit={v.get('hit', 0)} conf={v.get('conf_correct', 0)}/{v.get('conf_total', 0)}"
        table.append(row)
    print(json.dumps(table, indent=1))


def _load(path: str, subset: str) -> list[dict]:
    return [r for r in (json.loads(line) for line in Path(path).read_text().splitlines() if line.strip()) if r["subset"] == subset]


def _k4(r: dict) -> tuple:
    return (r["image"], r["true"], r["visible_frac"], r["pose"])


def _k6(r: dict) -> tuple:
    return _k4(r) + (r["iou"], r["area"])


def pair(args: argparse.Namespace) -> None:
    old = _load(args.old, args.subset)
    new = _load(args.new, args.subset)
    c4o, c4n = Counter(map(_k4, old)), Counter(map(_k4, new))
    c6o, c6n = Counter(map(_k6, old)), Counter(map(_k6, new))
    new_by4 = {_k4(r): r for r in new if c4n[_k4(r)] == 1}
    new_by6 = {_k6(r): r for r in new if c6n[_k6(r)] == 1}
    pairs = []
    unpaired_old = 0
    used = set()
    for r in old:
        m = None
        if c4o[_k4(r)] == 1 and _k4(r) in new_by4:
            m = new_by4[_k4(r)]
        elif c6o[_k6(r)] == 1 and _k6(r) in new_by6:
            m = new_by6[_k6(r)]
        if m is None or id(m) in used:
            unpaired_old += 1
            continue
        used.add(id(m))
        pairs.append((r["predicted"] == r["true"], m["predicted"] == m["true"]))
    a = sum(1 for o, n in pairs if o and n)
    b = sum(1 for o, n in pairs if o and not n)  # v11 right, v12 wrong
    c = sum(1 for o, n in pairs if not o and n)  # v11 wrong, v12 right
    d = sum(1 for o, n in pairs if not o and not n)
    nd = b + c
    # exact two-sided binomial McNemar
    k = min(b, c)
    p_exact = min(1.0, 2 * sum(math.comb(nd, i) for i in range(k + 1)) / 2**nd) if nd else 1.0
    chi2 = (abs(b - c) - 1) ** 2 / nd if nd else 0.0
    print(
        json.dumps(
            {
                "subset": args.subset,
                "old": args.old,
                "new": args.new,
                "old_matched": len(old),
                "new_matched": len(new),
                "paired": len(pairs),
                "unpaired_old": unpaired_old,
                "unpaired_new": len(new) - len(used),
                "both_right": a,
                "old_right_new_wrong": b,
                "old_wrong_new_right": c,
                "both_wrong": d,
                "old_top1_on_paired": round((a + b) / len(pairs), 4) if pairs else None,
                "new_top1_on_paired": round((a + c) / len(pairs), 4) if pairs else None,
                "mcnemar_exact_p": p_exact,
                "mcnemar_chi2_cc": round(chi2, 3),
            },
            indent=1,
        )
    )


def main() -> None:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("summary")
    s.add_argument("items", nargs="+")
    p = sub.add_parser("perclass")
    p.add_argument("details", nargs="+")
    p.add_argument("--classes-new", default="catalog/classes-41.json")
    p.add_argument("--base", default="catalog/classes-23.json")
    q = sub.add_parser("pair")
    q.add_argument("--old", required=True)
    q.add_argument("--new", required=True)
    q.add_argument("--subset", default="test-crowded")
    args = ap.parse_args()
    {"summary": summary, "perclass": perclass, "pair": pair}[args.cmd](args)


if __name__ == "__main__":
    main()
