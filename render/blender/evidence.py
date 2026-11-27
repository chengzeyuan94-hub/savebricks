"""M2 gate evidence for the Blender synthetic sets (project .venv).

    .venv/bin/python render/blender/evidence.py

Writes evidence/synth-bl/: contact sheet of every image, instance-outline overlays, mask
alignment check (projected vs rendered mask IoU per isolated instance), three.js vs Blender
side-by-side, per-image timing / size table, px_per_stud and pose statistics, and a
format check that eval/run_eval.py's load_scene/build_gt read a Blender test image.
"""

from __future__ import annotations

import json
import statistics as st
import sys
from collections import Counter
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(ROOT))
from post import projected_mask  # noqa: E402

DATA = ROOT / "data" / "synth-bl"
OUT = ROOT / "evidence" / "synth-bl"
SETS = ["train-spread", "test-spread", "train-crowded", "test-crowded"]


def idmap(path: Path) -> np.ndarray:
    a = np.asarray(Image.open(path).convert("RGB"), dtype=np.int64)
    return a[:, :, 0] + 256 * a[:, :, 1] + 65536 * a[:, :, 2]


def contact_sheet(items: list[tuple[str, Path]], path: Path, cols: int = 8, cell: int = 300) -> None:
    rows = (len(items) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell, rows * (cell + 18)), (24, 24, 24))
    d = ImageDraw.Draw(sheet)
    for k, (label, p) in enumerate(items):
        im = Image.open(p).convert("RGB")
        im.thumbnail((cell, cell))
        x, y = (k % cols) * cell, (k // cols) * (cell + 18)
        sheet.paste(im, (x + (cell - im.width) // 2, y + (cell - im.height) // 2))
        d.text((x + 4, y + cell + 2), label, fill=(230, 230, 230))
    sheet.save(path, quality=88)


def overlay(setname: str, stem: str, path: Path) -> None:
    img = cv2.imread(str(DATA / setname / "img" / f"{stem}.jpg"))
    ids = idmap(DATA / setname / "inst" / f"{stem}.png")
    rng = np.random.default_rng(7)
    out = img.copy()
    for iid in np.unique(ids):
        if iid == 0:
            continue
        m = (ids == iid).astype(np.uint8)
        cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        col = tuple(int(c) for c in rng.integers(60, 255, 3))
        cv2.drawContours(out, cs, -1, col, 2)
    cv2.imwrite(str(path), out, [cv2.IMWRITE_JPEG_QUALITY, 88])


def mask_alignment(setname: str, stem: str) -> list[dict]:
    meta = json.loads((DATA / setname / "meta" / f"{stem}.json").read_text())
    sc = json.loads((DATA / setname / "scene" / f"{stem}.json").read_text())
    W, H = meta["width"], meta["height"]
    ids = idmap(DATA / setname / "inst" / f"{stem}.png")
    vis = {i["id"]: i for i in meta["instances"]}
    proj = {}
    for inst in sc["instances"]:
        pm = projected_mask(inst, sc["camera"], W, H)
        if pm is not None and pm[2].any():
            proj[inst["id"]] = pm
    # isolated = the projected mask, dilated by 3 px, touches no other instance's projected mask;
    # then nothing can occlude it and its rendered mask must equal its projection
    owner = np.zeros((H, W), dtype=np.int32)
    count = np.zeros((H, W), dtype=np.uint8)
    k = np.ones((7, 7), np.uint8)
    for iid, (x0, y0, m) in proj.items():
        d = cv2.dilate(np.pad(m.astype(np.uint8), 3), k).astype(bool)
        h, w = d.shape
        X0, Y0 = x0 - 3, y0 - 3
        sx0, sy0 = max(0, X0), max(0, Y0)
        sx1, sy1 = min(W, X0 + w), min(H, Y0 + h)
        sub = d[sy0 - Y0 : sy1 - Y0, sx0 - X0 : sx1 - X0]
        count[sy0:sy1, sx0:sx1] += sub.astype(np.uint8)
    rows = []
    for iid, (x0, y0, m) in proj.items():
        h, w = m.shape
        info = vis.get(iid)
        if info is None or int(m.sum()) < 150:
            continue
        if x0 <= 0 or y0 <= 0 or x0 + w >= W or y0 + h >= H:
            continue
        if count[y0 : y0 + h, x0 : x0 + w][m].max() > 1:
            continue
        rend = ids[y0 : y0 + h, x0 : x0 + w] == iid
        inter = int((m & rend).sum())
        union = int((m | rend).sum()) + int((ids == iid).sum()) - int(rend.sum())
        rows.append({"id": iid, "part": info["part"], "projected_px": int(m.sum()), "rendered_px": int((ids == iid).sum()), "iou": round(inter / max(union, 1), 4)})
    return rows


def format_check() -> dict:
    from eval.run_eval import build_gt, load_scene
    from api.shape import load_parts

    parts = load_parts(ROOT)
    rows = load_scene(DATA / "test-spread", parts, "test-spread")
    labels, infos = build_gt(rows[0], parts)
    return {"set": "test-spread", "images_found": len(rows), "image": rows[0]["stem"], "label_shape": list(labels.shape),
            "gt_instances": len(infos), "targets": sum(1 for g in infos if g["target"]),
            "catalogue": sum(1 for g in infos if g["catalogue"]), "distractors": sum(1 for g in infos if g["distractor"]),
            "labelled_pixels": int((labels >= 0).sum())}


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    items, table = [], []
    pps_all, poses = [], Counter()
    poses_by_set: dict[str, Counter] = {}
    for s in SETS:
        poses_by_set[s] = Counter()
        for mp in sorted((DATA / s / "meta").glob("*.json")):
            m = json.loads(mp.read_text())
            items.append((f"{s} {mp.stem} n={len(m['instances'])}", DATA / s / "img" / f"{mp.stem}.jpg"))
            t = m["timings"]
            size = sum((DATA / s / sub / f"{mp.stem}{ext}").stat().st_size for sub, ext in (("img", ".jpg"), ("inst", ".png"), ("meta", ".json"), ("scene", ".json")))
            table.append({"set": s, "image": mp.stem, "instances": len(m["instances"]), "visible": sum(1 for i in m["instances"] if i["visible_px"] > 0),
                          "size": f"{m['width']}x{m['height']}", "px_per_stud": m["camera"]["px_per_stud"],
                          "background": m["background"]["params"]["material"], "hdri": m["light"]["hdri"],
                          "sim_s": t["sim_s"], "render_s": t["render_s"], "id_render_s": t["id_render_s"], "build_s": t["build_s"],
                          "post_s": round(t["post_image_s"] + t["projection_s"], 3), "mb": round(size / 1e6, 2),
                          "max_motion_last10_ldu": m["physics"]["max_motion_last10_ldu"], "min_z_ldu": m["physics"]["min_z_ldu"]})
            pps_all.append(m["camera"]["px_per_stud"])
            for i in m["instances"]:
                if i["visible_px"] > 0:
                    poses[i["pose"]] += 1
                    poses_by_set[s][i["pose"]] += 1
    contact_sheet(items, OUT / "contact-sheet.jpg")
    picks = [("train-spread", "000000"), ("test-spread", "000003"), ("train-crowded", "000001"), ("test-crowded", "000002")]
    for s, stem in picks:
        overlay(s, stem, OUT / f"overlay-{s}-{stem}.jpg")
    align = {}
    for s, stem in [("train-spread", "000000"), ("test-spread", "000001"), ("train-crowded", "000000"), ("test-crowded", "000000")]:
        rows = mask_alignment(s, stem)
        ious = [r["iou"] for r in rows]
        align[f"{s}/{stem}"] = {"instances_checked": len(rows), "iou_min": min(ious) if ious else None, "iou_median": st.median(ious) if ious else None,
                                "worst": sorted(rows, key=lambda r: r["iou"])[:5]}
    all_ious = [r for v in align.values() for r in ([v["iou_min"]] if v["iou_min"] is not None else [])]
    # three.js vs Blender side by side
    pairs = []
    for k, s in enumerate(["test-spread", "test-spread", "test-spread", "test-crowded", "test-crowded", "train-crowded"]):
        stem = f"{k:06d}"
        pairs.append((f"three.js {s} {stem}", ROOT / "data" / "synth" / s / "img" / f"{stem}.jpg"))
        pairs.append((f"Blender {s} {stem}", DATA / s / "img" / f"{stem}.jpg"))
    contact_sheet(pairs, OUT / "threejs-vs-blender.jpg", cols=4, cell=480)
    fmt = format_check()
    pps = sorted(pps_all)
    pos_n = sum(poses.values())
    report = {
        "images": len(table), "per_image": table,
        "timing_mean_s": {k: round(st.mean(r[k] for r in table), 2) for k in ("build_s", "sim_s", "render_s", "id_render_s", "post_s")},
        "mb_mean": round(st.mean(r["mb"] for r in table), 2),
        "px_per_stud": {"median": st.median(pps), "min": pps[0], "max": pps[-1], "p10": pps[len(pps) // 10], "p90": pps[(9 * len(pps)) // 10]},
        "poses_visible": {k: {"n": v, "share": round(v / pos_n, 3)} for k, v in poses.items()},
        "poses_by_set": {s: dict(c) for s, c in poses_by_set.items()},
        "mask_alignment": align,
        "mask_alignment_overall": {"min_iou": min(all_ious) if all_ious else None,
                                   "median_of_image_medians": st.median([v["iou_median"] for v in align.values() if v["iou_median"] is not None])},
        "format_check": fmt,
        "physics": {"max_motion_last10_ldu": max(r["max_motion_last10_ldu"] for r in table), "min_z_ldu": min(r["min_z_ldu"] for r in table)},
    }
    (OUT / "gate.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    lines = ["| set | image | inst | visible | size | px/stud | ground | HDRI | build s | sim s | render s | id s | post s | MB |", "|" + "---|" * 14]
    for r in table:
        lines.append(f"| {r['set']} | {r['image']} | {r['instances']} | {r['visible']} | {r['size']} | {r['px_per_stud']} | {r['background']} | {r['hdri']} | "
                     f"{r['build_s']} | {r['sim_s']} | {r['render_s']} | {r['id_render_s']} | {r['post_s']} | {r['mb']} |")
    (OUT / "per-image.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "per_image"}, indent=1))


if __name__ == "__main__":
    main()
