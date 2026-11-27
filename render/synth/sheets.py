"""Evidence for the synthetic data: contact sheets, instance-map visualisations, mask checks.

    .venv/bin/python render/synth/sheets.py            # all sets present under data/synth
writes evidence/synth/sheet-<set>.jpg, evidence/synth/inst-vis-<set>-<n>.jpg,
       evidence/synth/sheet-refs.jpg (RGB | alpha-masked), evidence/synth/checks.json
"""
from __future__ import annotations

import json
import os
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DATA = os.path.join(ROOT, "data", "synth")
EV = os.path.join(ROOT, "evidence", "synth")
try:
    FONT = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 15)
except Exception:  # noqa: BLE001
    FONT = ImageFont.load_default()


def label(img: Image.Image, text: str) -> None:
    d = ImageDraw.Draw(img)
    w = d.textlength(text, font=FONT)
    d.rectangle([0, 0, w + 8, 20], fill=(0, 0, 0))
    d.text((4, 2), text, fill=(255, 255, 255), font=FONT)


def photo_sheet(name: str, k: int = 16, cell: int = 380, cols: int = 4) -> str | None:
    d = os.path.join(DATA, name)
    if not os.path.isdir(os.path.join(d, "img")):
        return None
    files = sorted(os.listdir(os.path.join(d, "img")))
    if not files:
        return None
    step = max(1, len(files) // k)
    pick = files[::step][:k]
    rows = (len(pick) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell, rows * cell), (30, 30, 30))
    for i, f in enumerate(pick):
        im = Image.open(os.path.join(d, "img", f)).convert("RGB")
        meta = json.load(open(os.path.join(d, "meta", f.replace(".jpg", ".json"))))
        im.thumbnail((cell - 6, cell - 6))
        label(im, f"{f[:-4]} {meta['background']['family']} {len(meta['instances'])} inst {meta['camera']['px_per_1x2']:.0f}px/1x2")
        sheet.paste(im, ((i % cols) * cell + (cell - im.width) // 2, (i // cols) * cell + (cell - im.height) // 2))
    out = os.path.join(EV, f"sheet-{name}.jpg")
    sheet.save(out, quality=88)
    return out


def id_colour(i: int) -> tuple[int, int, int]:
    r = random.Random(i * 7919)
    return (r.randint(40, 255), r.randint(40, 255), r.randint(40, 255))


def inst_vis(name: str, n: int) -> tuple[str, dict]:
    d = os.path.join(DATA, name)
    f = f"{n:06d}"
    im = Image.open(os.path.join(d, "img", f + ".jpg")).convert("RGB")
    ids = np.asarray(Image.open(os.path.join(d, "inst", f + ".png")).convert("RGB")).astype(np.int64)
    idm = ids[..., 0] + 256 * ids[..., 1] + 65536 * ids[..., 2]
    meta = json.load(open(os.path.join(d, "meta", f + ".json")))
    lut = {}
    col = np.zeros(idm.shape + (3,), np.uint8)
    for u in np.unique(idm):
        if u:
            col[idm == u] = id_colour(int(u))
    a = np.asarray(im).astype(np.float32)
    mask = idm > 0
    blend = a.copy()
    blend[mask] = a[mask] * 0.35 + col[mask] * 0.65
    ov = Image.fromarray(blend.astype(np.uint8))
    dr = ImageDraw.Draw(ov)
    # check: meta bbox / visible_px against the id map
    bad = 0
    for inst in meta["instances"]:
        x, y, w, h = inst["bbox"]
        if inst["visible_px"]:
            dr.rectangle([x, y, x + w - 1, y + h - 1], outline=id_colour(inst["id"]))
        ys, xs = np.nonzero(idm == inst["id"])
        if len(xs) != inst["visible_px"] or (len(xs) and [int(xs.min()), int(ys.min()), int(xs.max() - xs.min() + 1), int(ys.max() - ys.min() + 1)] != [x, y, w, h]):
            bad += 1
        lut[inst["id"]] = inst
    both = Image.new("RGB", (im.width * 2 + 10, im.height), (20, 20, 20))
    both.paste(im, (0, 0))
    both.paste(ov, (im.width + 10, 0))
    label(both, f"{name} {f}: photo | instance map ({len(meta['instances'])} instances)")
    out = os.path.join(EV, f"inst-vis-{name}-{f}.jpg")
    both.save(out, quality=88)
    ids_in_map = set(int(u) for u in np.unique(idm) if u)
    return out, {"image": f, "instances": len(meta["instances"]), "meta_vs_map_mismatch": bad,
                 "ids_in_map_not_in_meta": len(ids_in_map - set(lut))}


def refs_sheet(k: int = 48, cols: int = 8) -> str | None:
    idx = os.path.join(DATA, "refs", "index.jsonl")
    if not os.path.isfile(idx):
        return None
    rows = [json.loads(ln) for ln in open(idx)]
    random.Random(3).shuffle(rows)
    rows = rows[:k]
    T = 224
    nrow = (len(rows) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * 2 * T + cols * 6, nrow * T), (30, 30, 30))
    for i, r in enumerate(rows):
        im = Image.open(os.path.join(DATA, "refs", r["file"]))
        rgb = im.convert("RGB")
        a = np.asarray(im)[..., 3:4].astype(np.float32) / 255
        masked = Image.fromarray((np.asarray(rgb) * a + 128 * (1 - a)).astype(np.uint8))
        lab = rgb.copy()
        label(lab, f"{r['part']} c{r['colour']} {r['pose']} y{r['yaw']:.0f} t{r['tilt']:.0f}")
        x = (i % cols) * (2 * T + 6)
        sheet.paste(lab, (x, (i // cols) * T))
        sheet.paste(masked, (x + T, (i // cols) * T))
    out = os.path.join(EV, "sheet-refs.jpg")
    sheet.save(out, quality=85)
    return out


def set_stats(name: str) -> dict | None:
    d = os.path.join(DATA, name, "meta")
    if not os.path.isdir(d):
        return None
    files = sorted(os.listdir(d))
    n_inst, other, vis, fam, poses, s12, parts = [], 0, [], {}, {}, [], set()
    tot = 0
    for f in files:
        m = json.load(open(os.path.join(d, f)))
        n_inst.append(len(m["instances"]))
        fam[m["background"]["family"]] = fam.get(m["background"]["family"], 0) + 1
        s12.append(m["camera"]["px_per_1x2"])
        for i in m["instances"]:
            tot += 1
            other += i["part"].startswith("other:")
            vis.append(i["visible_frac"])
            poses[i["pose"]] = poses.get(i["pose"], 0) + 1
            parts.add(i["part"])
    vis_a = np.array(vis)
    return {"images": len(files), "instances": tot, "inst_per_image_min_med_max": [int(min(n_inst)), int(np.median(n_inst)), int(max(n_inst))],
            "distractor_share": round(other / max(tot, 1), 3), "families": fam, "poses": poses,
            "px_per_1x2_min_med_max": [min(s12), float(np.median(s12)), max(s12)],
            "visible_frac_lt_0.5": round(float((vis_a < 0.5).mean()), 3), "fully_hidden": int((vis_a == 0).sum()),
            "distinct_parts": len(parts)}


def main() -> int:
    os.makedirs(EV, exist_ok=True)
    checks = {}
    for name in ("train-spread", "train-crowded", "test-spread", "test-crowded"):
        p = photo_sheet(name)
        if p:
            print("wrote", p)
            res = []
            for n in (0, 1):
                out, c = inst_vis(name, n)
                print("wrote", out, c)
                res.append(c)
            checks[name] = {"inst_vis": res, "stats": set_stats(name)}
            print(name, json.dumps(checks[name]["stats"]))
        ma = os.path.join(EV, f"mask-alignment-{name}.json")
        if os.path.isfile(ma) and name in checks:
            errs = []
            for im in json.load(open(ma)):
                for i in im["instances"]:
                    pb, mb = i["projected_bbox"], i["mask_bbox_full"]
                    errs.append(max(abs(pb[0] - mb[0]), abs(pb[1] - mb[1]), abs(pb[0] + pb[2] - mb[0] - mb[2]), abs(pb[1] + pb[3] - mb[1] - mb[3])))
            checks[name]["mask_vs_projected_bbox"] = {"instances": len(errs), "max_edge_err_px": round(max(errs), 3) if errs else None}
            print(name, "mask alignment", checks[name]["mask_vs_projected_bbox"])
    p = refs_sheet()
    if p:
        print("wrote", p)
    with open(os.path.join(EV, "checks.json"), "w") as fh:
        json.dump(checks, fh, indent=1)
    return 0


if __name__ == "__main__":
    sys.exit(main())
