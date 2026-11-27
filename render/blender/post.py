"""Post-process Blender raw renders into the three.js synthetic-set format (project .venv).

    .venv/bin/python render/blender/post.py --set train-spread --n 0 [--verify]

Reads data/synth-bl/<set>/raw/<n>/{beauty.png,id.png,scene.json} and writes
img/<n>.jpg, inst/<n>.png, meta/<n>.json (same fields as data/synth/*/meta) and keeps the
scene record as scene/<n>.json. full_px is computed by projecting every instance's triangles
with the scene camera and rasterising them (pixel-centre sampling, 4x supersampled grid);
visible_px and bbox come from the rendered id map.
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import sys
import time
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
from split_bl import SPLITS  # noqa: E402

S = 0.01
_MESH: dict[str, np.ndarray] = {}
_INDEX: dict[str, dict] = {}


def mesh_tris(key: str) -> np.ndarray:
    """(T, 3, 3) triangle vertices in Blender part-local metres."""
    if key in _MESH:
        return _MESH[key]
    if not _INDEX:
        c = json.loads((ROOT / "web/public/meshes/index.json").read_text())["parts"]
        d = json.loads((ROOT / "render/synth/distractors/index.json").read_text())["parts"]
        _INDEX.update({k: v | {"dir": "web/public/meshes"} for k, v in c.items()})
        _INDEX.update({"other:" + k: v | {"dir": "render/synth/distractors"} for k, v in d.items()})
    inf = _INDEX[key]
    raw = np.fromfile(ROOT / inf["dir"] / inf["file"], dtype="<f4", count=inf["tris"] * 9).reshape(-1, 3)
    v = np.stack([raw[:, 0], raw[:, 2], -raw[:, 1]], axis=1).astype(np.float64) * S
    _MESH[key] = v.reshape(-1, 3, 3)
    return _MESH[key]


def project(points: np.ndarray, cam: dict) -> tuple[np.ndarray, np.ndarray]:
    M = np.array(cam["matrix_world"], dtype=np.float64)
    inv = np.linalg.inv(M)
    pc = points @ inv[:3, :3].T + inv[:3, 3]
    z = -pc[:, 2]
    u = cam["cx"] + cam["fx"] * pc[:, 0] / z
    v = cam["cy"] - cam["fy"] * pc[:, 1] / z
    return np.stack([u, v], axis=1), z


def projected_mask(inst: dict, cam: dict, W: int, H: int, k: int = 4):
    """Unoccluded in-frame mask of one instance: (x0, y0, bool crop) or None."""
    tris = mesh_tris(inst["part"])
    M = np.array(inst["matrix"], dtype=np.float64)
    pts = tris.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    uv, z = project(pts, cam)
    if np.any(z <= 1e-6):
        # parts behind / at the camera plane cannot appear in the frame (none do in practice)
        tri_ok = np.all(z.reshape(-1, 3) > 1e-6, axis=1)
        uv = uv.reshape(-1, 3, 2)[tri_ok].reshape(-1, 2)
    if len(uv) == 0:
        return None
    x0 = max(0, int(math.floor(uv[:, 0].min() - 0.5)))
    y0 = max(0, int(math.floor(uv[:, 1].min() - 0.5)))
    x1 = min(W, int(math.ceil(uv[:, 0].max() + 0.5)) + 1)
    y1 = min(H, int(math.ceil(uv[:, 1].max() + 0.5)) + 1)
    if x1 <= x0 or y1 <= y0:
        return None
    w, h = x1 - x0, y1 - y0
    big = np.zeros(((h - 1) * k + 1, (w - 1) * k + 1), dtype=np.uint8)
    # original pixel (x, y) has its centre at (x + .5, y + .5); map centres onto big-grid integers
    fx = (uv[:, 0] - 0.5 - x0) * k
    fy = (uv[:, 1] - 0.5 - y0) * k
    q = np.round(np.stack([fx, fy], axis=1) * 16).astype(np.int64).reshape(-1, 3, 2)
    lim = 16 * max(big.shape) * 4
    for tri in q:
        if np.abs(tri).max() > lim:
            continue
        area2 = (tri[1, 0] - tri[0, 0]) * (tri[2, 1] - tri[0, 1]) - (tri[2, 0] - tri[0, 0]) * (tri[1, 1] - tri[0, 1])
        if area2 == 0:
            continue
        cv2.fillConvexPoly(big, tri.astype(np.int32), 1, lineType=cv2.LINE_8, shift=4)
    return x0, y0, big[::k, ::k].astype(bool)


def srgb_to_lin(x: np.ndarray) -> np.ndarray:
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(x: np.ndarray) -> np.ndarray:
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def band(rng: np.random.Generator, bands: list[list[float]]) -> float:
    widths = np.array([b - a for a, b in bands], dtype=float)
    a, b = bands[int(rng.choice(len(bands), p=widths / widths.sum()))]
    return float(rng.uniform(a, b))


def tone(x: np.ndarray, white: float) -> np.ndarray:
    """Phone-like global tone curve on linear values: extended Reinhard shoulder, sRGB encode."""
    y = x * (1 + x / (white * white)) / (1 + x)
    y = y / (white * (1 + 1 / white) / (1 + white) / white)    # normalise so tone(white) == 1
    return lin_to_srgb(y)


def phone_post(lin: np.ndarray, seed: int, split: str) -> tuple[np.ndarray, dict]:
    """Partial auto white balance + auto exposure + tone curve, WB jitter, blur, vignette, noise."""
    rng = np.random.default_rng(seed ^ 0x5BD1E995)
    sd = SPLITS[split]
    img = np.nan_to_num(lin.astype(np.float32), nan=0.0, posinf=50.0)
    img = np.clip(img, 0, 50)
    lum = img @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    lo, hi = np.percentile(lum, [5, 97])
    sel = (lum > lo) & (lum < hi)
    means = img[sel].mean(axis=0) + 1e-6
    awb_strength = float(rng.uniform(0.5, 0.85))
    # phones correct only part of a strong cast, and never by huge factors
    gains = np.clip((means[1] / means) ** awb_strength, 0.75, 1.35)
    wb_jitter = np.array([rng.uniform(0.96, 1.04), 1.0, rng.uniform(0.96, 1.04)], dtype=np.float32)
    img = img * (gains * wb_jitter).astype(np.float32)
    lum = img @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    target = band(rng, sd["ae_target"])   # median display value after exposure + tone curve
    white = float(rng.uniform(2.5, 6.0))
    med = float(np.median(lum))
    # solve tone(med * g) == target for g (monotone; bisection)
    lo_g, hi_g = 1e-3, 1e3
    for _ in range(50):
        g = math.sqrt(lo_g * hi_g)
        if float(tone(np.array(med * g), white)) < target:
            lo_g = g
        else:
            hi_g = g
    exp_gain = float(math.sqrt(lo_g * hi_g))
    out = tone(img * exp_gain, white) * 255.0
    out = out.astype(np.float32)
    blur = 0.0 if rng.random() < 0.25 else float(rng.uniform(0.0, 1.4))
    if blur > 0.15:
        out = cv2.GaussianBlur(out, (0, 0), blur)
    H, W = out.shape[:2]
    vign = float(rng.uniform(0.05, 0.3))
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    r2 = ((xx - W / 2) ** 2 + (yy - H / 2) ** 2) / ((W / 2) ** 2 + (H / 2) ** 2)
    out = out * (1 - vign * r2)[:, :, None]
    noise = float(rng.uniform(1.0, 6.0))
    chroma = float(rng.uniform(0.0, 2.5))
    out = out + rng.normal(0, noise, (H, W, 1)).astype(np.float32)
    if chroma > 0:
        out = out + rng.normal(0, chroma, (H, W, 3)).astype(np.float32)
    jpeg_q = int(rng.integers(65, 96))
    info = {"auto_wb_gains": [round(float(g), 4) for g in gains], "auto_wb_strength": round(awb_strength, 3),
            "white_balance": [round(float(x), 3) for x in wb_jitter], "ae_target": round(target, 3), "exposure_gain": round(exp_gain, 4),
            "tone_white": round(white, 3),
            "blur": round(blur, 3), "vignette": round(vign, 3), "sensor_noise": round(noise, 2), "chroma_noise": round(chroma, 2), "jpeg_q": jpeg_q}
    return np.clip(out + 0.5, 0, 255).astype(np.uint8), info


def pose_of(matrix: list[list[float]]) -> str:
    R = np.array(matrix, dtype=np.float64)[:3, :3]
    axis = R[:, 2] / max(np.linalg.norm(R[:, 2]), 1e-9)   # local +Z = LDraw -Y = stud direction
    ang = math.degrees(math.acos(max(-1.0, min(1.0, axis[2]))))
    return "up" if ang < 45 else ("down" if ang > 135 else "side")


def process(setdir: Path, n: int, verify: bool = False, keep_raw: bool = False) -> dict:
    t0 = time.perf_counter()
    raw = setdir / "raw" / f"{n:06d}"
    sc = json.loads((raw / "scene.json").read_text())
    W, H = sc["width"], sc["height"]
    import OpenEXR

    with OpenEXR.File(str(raw / "beauty.exr")) as ef:
        ch = ef.channels()
        if "RGB" in ch:
            beauty = np.asarray(ch["RGB"].pixels, dtype=np.float32)
        else:
            beauty = np.stack([np.asarray(ch[c].pixels, dtype=np.float32) for c in ("R", "G", "B")], axis=2)
    if beauty.shape[:2] != (H, W):
        raise RuntimeError(f"bad beauty exr {raw}: {beauty.shape}")
    idrgb = cv2.cvtColor(cv2.imread(str(raw / "id.png"), cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB).astype(np.int64)
    idmap = idrgb[:, :, 0] + 256 * idrgb[:, :, 1] + 65536 * idrgb[:, :, 2]
    nmax = max(i["id"] for i in sc["instances"]) + 1
    if idmap.max() >= nmax:
        raise RuntimeError(f"id map has unknown id {idmap.max()} (max {nmax - 1}) in {raw}")
    vis = np.bincount(idmap.ravel(), minlength=nmax)
    photo, post = phone_post(beauty, sc["seed"], sc["split"])
    t_post_img = time.perf_counter() - t0

    tp = time.perf_counter()
    instances = []
    proj: dict[int, tuple[int, int, np.ndarray]] = {}
    for inst in sc["instances"]:
        iid = inst["id"]
        pm = projected_mask(inst, sc["camera"], W, H)
        full = int(pm[2].sum()) if pm is not None else 0
        if pm is not None and full:
            proj[iid] = pm
        v = int(vis[iid])
        if full == 0 and v == 0:
            continue
        if v:
            ys, xs = np.nonzero(idmap == iid) if v < 50000 else np.nonzero(idmap == iid)
            bbox = [int(xs.min()), int(ys.min()), int(xs.max() - xs.min() + 1), int(ys.max() - ys.min() + 1)]
        else:
            bbox = [0, 0, 0, 0]
        fullc = max(full, v)
        instances.append({"id": iid, "part": inst["part"], "colour": inst["colour"], "pose": pose_of(inst["matrix"]),
                          "visible_px": v, "full_px": fullc, "visible_frac": round(v / max(fullc, 1), 4), "bbox": bbox})
    t_proj = time.perf_counter() - tp

    verify_rows = None
    if verify:
        cover = np.zeros((H, W), dtype=np.uint8)
        for x0, y0, m in proj.values():
            d = cv2.dilate(m.astype(np.uint8), np.ones((5, 5), np.uint8))
            ys, xs = np.nonzero(d)
            yy, xx = ys + y0 - 2 * 0, xs + x0
            ok = (yy < H) & (xx < W)
            np.add.at(cover, (yy[ok], xx[ok]), 1)
        verify_rows = []
        for iid, (x0, y0, m) in proj.items():
            h, w = m.shape
            if x0 <= 0 or y0 <= 0 or x0 + w >= W or y0 + h >= H:
                continue
            if cover[y0 : y0 + h, x0 : x0 + w][m].max() > 1:
                continue   # projected mask touches another instance: occlusion possible
            rend = idmap[y0 : y0 + h, x0 : x0 + w] == iid
            if int((idmap == iid).sum()) != int(rend.sum()):
                continue
            inter = int((m & rend).sum())
            union = int((m | rend).sum())
            verify_rows.append({"id": iid, "part": next(i["part"] for i in sc["instances"] if i["id"] == iid),
                                "projected_px": int(m.sum()), "rendered_px": int(rend.sum()), "iou": round(inter / max(union, 1), 4)})

    for sub in ("img", "inst", "meta", "scene"):
        (setdir / sub).mkdir(parents=True, exist_ok=True)
    stem = f"{n:06d}"
    cv2.imwrite(str(setdir / "img" / f"{stem}.jpg"), cv2.cvtColor(photo, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, post["jpeg_q"]])
    inst_png = np.stack([idmap % 256, (idmap // 256) % 256, idmap // 65536], axis=2).astype(np.uint8)
    cv2.imwrite(str(setdir / "inst" / f"{stem}.png"), cv2.cvtColor(inst_png, cv2.COLOR_RGB2BGR))
    cam = sc["camera"]
    poses = [i["pose"] for i in instances]
    motion = [i["motion_last10_ldu"] for i in sc["instances"]]
    minz = [i["min_z_ldu"] for i in sc["instances"]]
    meta = {
        "width": W, "height": H, "seed": sc["seed"], "subset": sc["subset"],
        "background": sc["background"],
        "light": sc["light"],
        "camera": {"tilt_deg": cam["tilt_deg"], "fov": cam["fov"], "fov_h": cam["fov_h"], "fov_long": cam["fov_long_deg"], "yaw": cam["yaw"],
                   "aspect": cam["aspect"], "px_per_stud": cam["px_per_stud"], "distance_ldu": cam["distance_ldu"],
                   "sensor_noise": post["sensor_noise"], "chroma_noise": post["chroma_noise"], "vignette": post["vignette"],
                   "white_balance": post["white_balance"], "auto_wb_gains": post["auto_wb_gains"], "auto_wb_strength": post["auto_wb_strength"],
                   "ae_target": post["ae_target"], "exposure_gain": post["exposure_gain"], "tone_white": post["tone_white"], "layout": cam["layout"]},
        "jpeg_q": post["jpeg_q"],
        "blur": post["blur"],
        "generator": "render/blender (Blender 5.2.1 Cycles + Bullet rigid body) + render/blender/post.py",
        "render": sc["render"],
        "physics": {"frames": sc["render"]["sim_frames"], "max_motion_last10_ldu": round(max(motion), 3) if motion else 0,
                    "min_z_ldu": round(min(minz), 3) if minz else 0},
        "pose_counts": {p: poses.count(p) for p in ("up", "down", "side")},
        "timings": sc["timings"] | {"post_image_s": round(t_post_img, 3), "projection_s": round(t_proj, 3)},
        "instances": instances,
    }
    (setdir / "meta" / f"{stem}.json").write_text(json.dumps(meta), encoding="utf-8")
    shutil.copy2(raw / "scene.json", setdir / "scene" / f"{stem}.json")
    if not keep_raw:
        shutil.rmtree(raw)
    return {"n": n, "instances": len(instances), "post_s": round(time.perf_counter() - t0, 3), "verify": verify_rows, "timings": meta["timings"]}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(ROOT / "data" / "synth-bl"))
    ap.add_argument("--set", required=True)
    ap.add_argument("--n", type=int, nargs="+", required=True)
    ap.add_argument("--verify", action="store_true")
    ap.add_argument("--keep-raw", action="store_true")
    args = ap.parse_args()
    for n in args.n:
        r = process(Path(args.data) / args.set, n, args.verify, args.keep_raw)
        print(json.dumps(r))


if __name__ == "__main__":
    main()
