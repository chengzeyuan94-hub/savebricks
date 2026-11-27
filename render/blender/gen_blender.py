"""Blender (Cycles + rigid-body) synthetic photo generator: scene build, physics, render.

Runs inside Blender (driven by render/blender/run.py):

    Blender --background --factory-startup --python render/blender/gen_blender.py -- \
        --set train-spread --indices 0,2,4 --out data/synth-bl

For each image index n it writes data/synth-bl/<set>/raw/<n:06d>/ with
  beauty.png  16-bit RGB Cycles render (AgX view transform, OIDN denoised)
  id.png      8-bit RGB instance ids (R + 256G + 65536B), 1 sample at the pixel centre, no filter
  scene.json  everything post.py needs (camera, instance transforms, light, background, timings)
post.py (project .venv) then computes full_px by projecting the meshes, applies the camera
post-processing and writes the final img/inst/meta files in the three.js set format.

Units: 1 LDU = 0.01 m (25x real size; LEGO is 0.4 mm/LDU). Bullet behaves well at this size.
LDraw (X, Y down, Z) -> Blender (X, Z, -Y) * 0.01 (a proper rotation, Blender is Z-up).
"""

from __future__ import annotations

import json
import math
import random
import sys
import time
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ASSETS = HERE / "assets"
S = 0.01                      # metres per LDU
STUD = 20 * S                 # stud pitch in scene metres
REAL = 0.0004 / S             # real metres per scene metre (texture scale): 1/25

sys.path.insert(0, str(HERE))
from split_bl import SET_SEEDS, SPLITS  # noqa: E402

EXTRA = [47, 47, 43, 36, 46, 34, 33, 28, 378, 272, 484, 26, 330, 308, 84, 191, 226, 321, 379, 30, 80, 135, 297, 10, 85, 3, 68, 13]
TYRES = {"3641", "6015", "56891"}


# --------------------------------------------------------------------------- data
def parse_ldconfig() -> dict[int, dict]:
    out = {}
    for line in (ROOT / "ldraw" / "LDConfig.ldr").read_text(encoding="utf-8", errors="replace").splitlines():
        t = line.split()
        if len(t) >= 9 and t[0] == "0" and t[1] == "!COLOUR":
            try:
                code = int(t[t.index("CODE") + 1])
                hexv = t[t.index("VALUE") + 1]
            except (ValueError, IndexError):
                continue
            alpha = int(t[t.index("ALPHA") + 1]) / 255 if "ALPHA" in t else 1.0
            rest = " ".join(t)
            out[code] = {"rgb": hexv, "alpha": alpha, "trans": alpha < 1, "metal": any(k in rest for k in ("METAL", "CHROME", "PEARLESCENT"))}
    return out


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_linear(h: str) -> tuple[float, float, float]:
    h = h.lstrip("#")
    return tuple(srgb_to_linear(int(h[i : i + 2], 16) / 255) for i in (0, 2, 4))  # type: ignore[return-value]


class PartLib:
    """Mesh packs -> one shared Blender mesh per part (linked duplicates per instance)."""

    def __init__(self) -> None:
        self.parts = json.loads((ROOT / "catalog" / "parts.json").read_text())["parts"]
        self.cat_colours = [c["code"] for c in json.loads((ROOT / "catalog" / "colours.json").read_text())["colours"]]
        cidx = json.loads((ROOT / "web" / "public" / "meshes" / "index.json").read_text())["parts"]
        didx = json.loads((ROOT / "render" / "synth" / "distractors" / "index.json").read_text())["parts"]
        self.info: dict[str, dict] = {}
        for p in self.parts:
            self.info[p["id"]] = cidx[p["id"]] | {"dir": "web/public/meshes", "distractor": False, "group": p["kind"], "id": p["id"]}
        for pid, inf in didx.items():
            self.info["other:" + pid] = inf | {"dir": "render/synth/distractors", "distractor": True, "group": inf.get("group", "misc"), "id": pid}
        self.cat_keys = [p["id"] for p in self.parts]
        self.dis_keys = ["other:" + k for k in didx]
        self.meshes: dict[str, bpy.types.Mesh] = {}
        self.verts: dict[str, np.ndarray] = {}

    def mesh(self, key: str) -> bpy.types.Mesh:
        if key in self.meshes:
            return self.meshes[key]
        inf = self.info[key]
        raw = np.fromfile(ROOT / inf["dir"] / inf["file"], dtype="<f4", count=inf["tris"] * 9).reshape(-1, 3)
        v = np.stack([raw[:, 0], raw[:, 2], -raw[:, 1]], axis=1) * S
        me = bpy.data.meshes.new("part_" + key)
        n = len(v) // 3
        me.vertices.add(len(v))
        me.vertices.foreach_set("co", v.astype(np.float32).ravel())
        me.loops.add(len(v))
        me.loops.foreach_set("vertex_index", np.arange(len(v), dtype=np.int32))
        me.polygons.add(n)
        me.polygons.foreach_set("loop_start", np.arange(0, len(v), 3, dtype=np.int32))
        mat_idx = np.zeros(n, dtype=np.int32)
        for k, fx in enumerate(inf["fixed"]):
            mat_idx[fx["start"] : fx["start"] + fx["count"]] = k + 1
        me.polygons.foreach_set("material_index", mat_idx)
        me.update()
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bm.to_mesh(me)
        bm.free()
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(38))
        for _ in range(1 + len(inf["fixed"])):
            me.materials.append(None)
        me.use_fake_user = True
        self.meshes[key] = me
        co = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get("co", co)
        self.verts[key] = co.reshape(-1, 3)
        return me


# --------------------------------------------------------------------------- helpers
def kelvin_rgb(k: float) -> tuple[float, float, float]:
    t = k / 100
    if t <= 66:
        r, g = 255.0, 99.4708025861 * math.log(t) - 161.1195681661
    else:
        r, g = 329.698727446 * (t - 60) ** -0.1332047592, 288.1221695283 * (t - 60) ** -0.0755148492
    b = 255.0 if t >= 66 else (0.0 if t <= 19 else 138.5177312231 * math.log(t - 10) - 305.0447927307)
    return tuple(max(0.0, min(255.0, x)) / 255 for x in (r, g, b))  # type: ignore[return-value]


def band(rng: random.Random, bands: list[list[float]]) -> float:
    widths = [b - a for a, b in bands]
    a, b = rng.choices(bands, weights=widths)[0]
    return rng.uniform(a, b)


def log_range(rng: random.Random, a: float, b: float) -> float:
    return math.exp(rng.uniform(math.log(a), math.log(b)))


def rand_quat(rng: random.Random) -> Quaternion:
    u1, u2, u3 = rng.random(), rng.random(), rng.random()
    return Quaternion((math.sqrt(u1) * math.cos(2 * math.pi * u3), math.sqrt(1 - u1) * math.sin(2 * math.pi * u2),
                       math.sqrt(1 - u1) * math.cos(2 * math.pi * u2), math.sqrt(u1) * math.sin(2 * math.pi * u3)))


def rest_quat(rng: random.Random, flat: bool) -> tuple[Quaternion, str]:
    pose = rng.choices(["up", "down", "side"], weights=[0.62, 0.28, 0.10] if flat else [0.5, 0.22, 0.28])[0]
    if pose == "up":
        q = Quaternion()
    elif pose == "down":
        q = Quaternion((1, 0, 0), math.pi)
    else:
        ax = rng.choice([(1, 0, 0), (0, 1, 0)])
        q = Quaternion(ax, rng.choice([-1, 1]) * math.pi / 2)
    return q, pose


def point_in_poly(x: float, y: float, poly: list[tuple[float, float]]) -> bool:
    inside = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def poly_area(poly: list[tuple[float, float]]) -> float:
    return abs(sum(poly[i][0] * poly[i - 1][1] - poly[i - 1][0] * poly[i][1] for i in range(len(poly)))) / 2


def shrink(poly, f):
    cx = sum(p[0] for p in poly) / len(poly)
    cy = sum(p[1] for p in poly) / len(poly)
    return [(cx + (x - cx) * f, cy + (y - cy) * f) for x, y in poly]


# --------------------------------------------------------------------------- scene pieces
def clear_scene() -> None:
    scene = bpy.context.scene
    if scene.rigidbody_world is not None:
        bpy.ops.rigidbody.world_remove()
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.materials, bpy.data.lights, bpy.data.cameras, bpy.data.worlds):
        for d in list(coll):
            if not d.use_fake_user:
                coll.remove(d)
    for c in list(bpy.data.collections):
        bpy.data.collections.remove(c)
    for m in list(bpy.data.meshes):
        if not m.use_fake_user:
            bpy.data.meshes.remove(m)
    bpy.context.view_layer.material_override = None
    bpy.context.view_layer.world_override = None


def setup_render(scene, W: int, H: int, samples: int) -> None:
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "METAL"
    c = scene.cycles
    c.device = "GPU"
    c.samples = samples
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.03
    c.use_denoising = True
    c.denoiser = "OPENIMAGEDENOISE"
    c.denoising_use_gpu = True
    c.pixel_filter_type = "BLACKMAN_HARRIS"
    c.filter_width = 1.5
    c.max_bounces = 6
    c.diffuse_bounces = 3
    c.glossy_bounces = 3
    c.transmission_bounces = 6
    c.transparent_max_bounces = 8
    c.caustics_reflective = False
    c.caustics_refractive = False
    c.sample_clamp_indirect = 8.0
    scene.render.resolution_x, scene.render.resolution_y = W, H
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.use_persistent_data = False
    scene.render.use_compositing = False
    scene.render.use_sequencer = False
    scene.render.dither_intensity = 0.0
    # beauty is written as linear scene-referred EXR; post.py applies the phone pipeline
    # (auto exposure, partial auto white balance, tone curve, noise, JPEG)
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.0
    scene.view_settings.gamma = 1.0
    scene.display_settings.display_device = "sRGB"
    im = scene.render.image_settings
    im.file_format = "OPEN_EXR"
    im.color_mode = "RGB"
    im.color_depth = "16"
    im.exr_codec = "ZIP"


def make_world(scene, hdri_path: Path, strength: float, rot_deg: float):
    w = bpy.data.worlds.new("world")
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value = (0, 0, math.radians(rot_deg))
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(hdri_path), check_existing=True)
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = strength
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
    nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    scene.world = w


def hdri_irradiance(path: Path, cache: dict) -> float:
    """Cosine-weighted mean radiance of the upper hemisphere (equirect), cached per file."""
    key = path.name
    if key in cache:
        return cache[key]
    img = bpy.data.images.load(str(path), check_existing=True)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)[:, :, :3]
    lum = px @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    rows = np.arange(h)
    elev = (rows + 0.5) / h * math.pi - math.pi / 2       # Blender pixel rows start at the bottom
    wgt = np.where(elev > 0, np.sin(elev) * np.cos(elev), 0.0)
    val = float((lum.mean(axis=1) * wgt).sum() / wgt.sum())
    cache[key] = val
    return val


def make_ground(rng: random.Random, mat_name: str, mat_info: dict) -> tuple[bpy.types.Object, dict]:
    d = ASSETS / mat_info["dir"]
    m = bpy.data.materials.new("ground")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    dims = mat_info.get("dimensions_mm")
    real_m = (float(dims[0]) / 1000.0) if dims else 1.0          # real-world width of one texture tile
    real_m = max(0.25, min(real_m, 4.0))
    tile = real_m / REAL * rng.uniform(0.55, 1.1)               # scene metres per tile
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1 / tile, 1 / tile, 1)
    mp.inputs["Rotation"].default_value = (0, 0, rng.uniform(0, 2 * math.pi))
    mp.inputs["Location"].default_value = (rng.random(), rng.random(), 0)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    texs = {}
    for k in ("albedo", "roughness", "normal"):
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(str(d / f"{k}.jpg"), check_existing=True)
        if k != "albedo":
            t.image.colorspace_settings.name = "Non-Color"
        nt.links.new(mp.outputs["Vector"], t.inputs["Vector"])
        texs[k] = t
    hsv = nt.nodes.new("ShaderNodeHueSaturation")
    hue, sat, val = rng.uniform(0.48, 0.52), rng.uniform(0.8, 1.15), rng.uniform(0.75, 1.2)
    hsv.inputs["Hue"].default_value, hsv.inputs["Saturation"].default_value, hsv.inputs["Value"].default_value = hue, sat, val
    nt.links.new(texs["albedo"].outputs["Color"], hsv.inputs["Color"])
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(hsv.outputs["Color"], bsdf.inputs["Base Color"])
    rmul = nt.nodes.new("ShaderNodeMath")
    rmul.operation = "MULTIPLY"
    rough_gain = rng.uniform(0.85, 1.15)
    rmul.inputs[1].default_value = rough_gain
    nt.links.new(texs["roughness"].outputs["Color"], rmul.inputs[0])
    rmax = nt.nodes.new("ShaderNodeMath")
    rmax.operation = "MAXIMUM"
    rough_floor = rng.uniform(0.38, 0.55)    # household surfaces are not mirror-glossy at phone scale
    rmax.inputs[1].default_value = rough_floor
    nt.links.new(rmul.outputs[0], rmax.inputs[0])
    nt.links.new(rmax.outputs[0], bsdf.inputs["Roughness"])
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nstr = rng.uniform(0.6, 1.2)
    nmap.inputs["Strength"].default_value = nstr
    nt.links.new(texs["normal"].outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    me = bpy.data.meshes.new("ground")
    R = 150.0
    me.from_pydata([(-R, -R, 0), (R, -R, 0), (R, R, 0), (-R, R, 0)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new("ground", me)
    ob.data.materials.append(m)
    bpy.context.scene.collection.objects.link(ob)
    params = {"material": mat_name, "tile_m_real": round(tile * REAL, 3), "hue": round(hue, 3), "saturation": round(sat, 3),
              "value": round(val, 3), "roughness_gain": round(rough_gain, 3), "roughness_floor": round(rough_floor, 3), "normal_strength": round(nstr, 3)}
    return ob, params


def part_material(rng: random.Random, code: int, ldc: dict, key: str) -> tuple[bpy.types.Material, dict]:
    lc = ldc.get(code, {"rgb": "#888888", "alpha": 1.0, "trans": False, "metal": False})
    r, g, b = hex_linear(lc["rgb"])
    # +-2 % HSL-ish jitter per piece
    import colorsys
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    l = min(1.0, max(0.0, l * (1 + rng.uniform(-0.04, 0.04))))
    s = min(1.0, max(0.0, s * (1 + rng.uniform(-0.04, 0.04))))
    r, g, b = colorsys.hls_to_rgb(h, l, s)
    m = bpy.data.materials.new(f"abs_{code}")
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    rough = rng.uniform(0.15, 0.45)
    bsdf.inputs["Base Color"].default_value = (r, g, b, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Specular IOR Level"].default_value = 0.5
    bsdf.inputs["IOR"].default_value = 1.54
    if lc["trans"]:
        bsdf.inputs["Transmission Weight"].default_value = 1.0
        bsdf.inputs["Roughness"].default_value = rough = rng.uniform(0.03, 0.12)
    elif lc["metal"]:
        bsdf.inputs["Metallic"].default_value = rng.uniform(0.7, 0.95)
    if key.split(":")[-1] in TYRES:
        bsdf.inputs["Roughness"].default_value = rough = rng.uniform(0.65, 0.85)
    bev = nt.nodes.new("ShaderNodeBevel")
    bev.samples = 4
    bev.inputs["Radius"].default_value = rng.uniform(0.25, 0.5) * S   # 0.1-0.2 mm real edge rounding
    nt.links.new(bev.outputs["Normal"], bsdf.inputs["Normal"])
    return m, {"roughness": round(rough, 3)}


def id_override_material() -> bpy.types.Material:
    m = bpy.data.materials.new("id_override")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    oi = nt.nodes.new("ShaderNodeObjectInfo")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 1.0
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(oi.outputs["Color"], em.inputs["Color"])
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return m


def camera_setup(rng, W, H, fov_long_deg, tilt_deg, yaw_deg, pps):
    cam_data = bpy.data.cameras.new("cam")
    cam_data.sensor_fit = "HORIZONTAL" if W >= H else "VERTICAL"
    cam_data.sensor_width = cam_data.sensor_height = 36.0
    cam_data.lens = 18.0 / math.tan(math.radians(fov_long_deg) / 2)
    cam_data.clip_start = 0.05
    cam_data.clip_end = 2000.0
    long_px = max(W, H)
    fx = cam_data.lens / 36.0 * long_px
    D = fx * STUD / pps
    t, y = math.radians(tilt_deg), math.radians(yaw_deg)
    pos = Vector((D * math.sin(t) * math.sin(y), -D * math.sin(t) * math.cos(y), D * math.cos(t)))
    fwd = (-pos).normalized()
    # image "up" points away from the camera's ground offset; random roll around the view axis
    ref = Vector((math.sin(y + math.pi), -math.cos(y + math.pi), 0.0)) if tilt_deg > 0.5 else Vector((-math.sin(y), math.cos(y), 0))
    right = fwd.cross(ref)
    if right.length < 1e-6:
        right = Vector((1, 0, 0))
    right.normalize()
    up = right.cross(fwd).normalized()
    rot = Matrix((right, up, -fwd)).transposed()
    ob = bpy.data.objects.new("cam", cam_data)
    ob.matrix_world = Matrix.Translation(pos) @ rot.to_4x4()
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.scene.camera = ob
    fov_v = 2 * math.degrees(math.atan(H / 2 / fx))
    fov_h = 2 * math.degrees(math.atan(W / 2 / fx))
    return ob, {"fx": fx, "fy": fx, "cx": W / 2, "cy": H / 2, "distance_m": D, "fov_v": fov_v, "fov_h": fov_h}


def ground_poly(cam_ob, intr, W, H):
    M = cam_ob.matrix_world
    o = M.translation
    poly = []
    for u, v in ((0, 0), (W, 0), (W, H), (0, H)):
        d_cam = Vector(((u - intr["cx"]) / intr["fx"], -(v - intr["cy"]) / intr["fy"], -1.0))
        d = (M.to_3x3() @ d_cam).normalized()
        if d.z >= -1e-3:
            d.z = -1e-3
        s = -o.z / d.z
        p = o + d * s
        poly.append((p.x, p.y))
    return poly


def posed_verts(lib: PartLib, key: str, q: Quaternion) -> np.ndarray:
    R = np.array(q.to_matrix(), dtype=np.float32)
    return lib.verts[key] @ R.T


# --------------------------------------------------------------------------- one image
def build_image(n: int, setname: str, lib: PartLib, ldc: dict, manifest: dict, hdri_cache: dict, samples: int, out_dir: Path) -> dict:
    t0 = time.perf_counter()
    split = "test" if setname.startswith("test") else "train"
    subset = setname.split("-")[1]
    crowded = subset == "crowded"
    sd = SPLITS[split]
    seed = SET_SEEDS[setname] + n
    lo, hi = sd["seeds"]
    if not lo <= seed <= hi:
        raise SystemExit(f"seed {seed} outside the {split} split range")
    rng = random.Random(seed)
    scene = bpy.context.scene
    clear_scene()

    aspect = rng.choices(["4:3", "3:4", "16:9"], weights=[0.6, 0.25, 0.15])[0]
    W, H = {"4:3": (2048, 1536), "3:4": (1536, 2048), "16:9": (2048, 1152)}[aspect]
    setup_render(scene, W, H, samples)
    fov_long = rng.uniform(60, 75)
    tilt = rng.uniform(0, 35)
    yaw = rng.uniform(0, 360)

    # ---- parts
    if crowded:
        n_req = int(round(log_range(rng, 100, 300)))
        dshare = rng.uniform(0.15, 0.35)
    else:
        n_req = 130
        dshare = rng.uniform(0.05, 0.2)

    def pick() -> str:
        if rng.random() < dshare:
            w = [0.2 if lib.info[k]["group"] == "plate" else 1.0 for k in lib.dis_keys]
            return rng.choices(lib.dis_keys, weights=w)[0]
        return rng.choice(lib.cat_keys)

    def colour_for(key: str) -> int:
        inf = lib.info[key]
        if not inf["distractor"]:
            w = [1.6 if c in (0, 15, 71, 72) else 1.0 for c in lib.cat_colours]
            return rng.choices(lib.cat_colours, weights=w)[0]
        cols = inf.get("colours", "any")
        if cols != "any":
            return rng.choice(cols)
        if rng.random() < 0.65:
            return rng.choice(lib.cat_colours)
        return rng.choice([c for c in EXTRA if c in ldc])

    def foot(key: str) -> float:
        v = lib.verts[key] if key in lib.verts else (lib.mesh(key), lib.verts[key])[1]
        ext = v.max(axis=0) - v.min(axis=0)
        return float(ext[0] * ext[1])

    # ---- camera scale: phone-like px per stud (median ~40, 18-80)
    if crowded:
        picks = [pick() for _ in range(n_req)]
        for k in picks:
            lib.mesh(k)
        foot_sum = sum(foot(k) for k in picks)
        density = rng.uniform(0.9, 1.8)
        region_area = foot_sum / density
        ell = rng.uniform(1.0, 1.6)
        ra = math.sqrt(region_area / math.pi * ell)
        rb = math.sqrt(region_area / math.pi / ell)
        shot = "fill" if rng.random() < 0.5 else "wide"
        if shot == "fill":
            fill = rng.uniform(0.55, 1.2)
            short_px = min(W, H)
            pps = short_px * STUD * fill / (2 * rb)
            pps = min(80.0, max(18.0, pps))
        else:
            pps = min(80.0, max(18.0, math.exp(rng.gauss(math.log(36), 0.3))))
        cam_ob, intr = camera_setup(rng, W, H, fov_long, tilt, yaw, pps)
        view = ground_poly(cam_ob, intr, W, H)
        layout = {"requested": n_req, "density": round(density, 3), "shot": shot, "region_axes_m": [round(ra, 3), round(rb, 3)]}
    else:
        pps = min(80.0, max(18.0, math.exp(rng.gauss(math.log(40), 0.28))))
        cam_ob, intr = camera_setup(rng, W, H, fov_long, tilt, yaw, pps)
        view = ground_poly(cam_ob, intr, W, H)
        fill = rng.uniform(0.62, 0.9)
        region = shrink(view, fill)
        density = rng.uniform(0.1, 0.3)
        target = density * poly_area(region)
        picks, acc = [], 0.0
        while len(picks) < n_req and (acc < target or len(picks) < 30):
            k = pick()
            lib.mesh(k)
            picks.append(k)
            acc += foot(k)
        layout = {"requested": len(picks), "density": round(density, 3), "region_scale": round(fill, 3)}

    # ---- initial placement
    placed: list[tuple[str, Quaternion, Vector, str]] = []   # key, rotation, location, initial pose
    if not crowded:
        picks.sort(key=lambda k: -foot(k))
        circles: list[tuple[float, float, float]] = []
        xs = [p[0] for p in region]
        ys = [p[1] for p in region]
        for key in picks:
            v0 = lib.verts[key]
            ext = v0.max(axis=0) - v0.min(axis=0)
            flat = ext[2] < 0.3 * max(ext[0], ext[1])
            for _ in range(60):
                qr, pose0 = rest_quat(rng, flat)
                tilt_q = Quaternion((rng.gauss(0, 1), rng.gauss(0, 1), 0), math.radians(rng.uniform(0, 12)))
                q = Quaternion((0, 0, 1), rng.uniform(0, 2 * math.pi)) @ tilt_q @ qr
                pv = posed_verts(lib, key, q)
                c = (pv.max(axis=0) + pv.min(axis=0)) / 2
                r = float(np.max(np.linalg.norm(pv[:, :2] - c[:2], axis=1)))
                x, y = rng.uniform(min(xs), max(xs)), rng.uniform(min(ys), max(ys))
                if not point_in_poly(x, y, region):
                    continue
                if any((x - cx) ** 2 + (y - cy) ** 2 < (r + cr + 0.01) ** 2 for cx, cy, cr in circles):
                    continue
                circles.append((x, y, r))
                z = -float(pv[:, 2].min()) + rng.uniform(0.01, 0.12)
                placed.append((key, q, Vector((x - c[0], y - c[1], z)), pose0))
                break
        layout["placed"] = len(placed)
    else:
        n_clusters = rng.randint(0, 4)
        centres = [(rng.gauss(0, ra * 0.35), rng.gauss(0, rb * 0.35)) for _ in range(n_clusters)]
        share = rng.uniform(0.3, 0.7)
        spheres: list[tuple[float, float, float, float]] = []
        for key in picks:
            q = rand_quat(rng)
            pv = posed_verts(lib, key, q)
            c = (pv.max(axis=0) + pv.min(axis=0)) / 2
            r = float(np.max(np.linalg.norm(pv - c, axis=1)))
            if centres and rng.random() < share:
                cx0, cy0 = rng.choice(centres)
                x, y = cx0 + rng.gauss(0, ra * 0.25), cy0 + rng.gauss(0, rb * 0.25)
            else:
                while True:
                    x, y = rng.uniform(-ra, ra), rng.uniform(-rb, rb)
                    if (x / ra) ** 2 + (y / rb) ** 2 <= 1:
                        break
            z = r + 0.005
            for sx, sy, sz, sr in spheres:
                d2 = (x - sx) ** 2 + (y - sy) ** 2
                rr = r + sr + 0.005
                if d2 < rr * rr:
                    z = max(z, sz + math.sqrt(rr * rr - d2))
            spheres.append((x, y, z, r))
            placed.append((key, q, Vector((x - c[0], y - c[1], z - c[2])), "random"))
        layout = layout | {"clusters": n_clusters, "placed": len(placed)}

    # ---- objects
    objs = []
    infos = []
    for i, (key, q, loc, pose0) in enumerate(placed):
        ob = bpy.data.objects.new(f"p{i + 1}", lib.mesh(key))
        ob.rotation_mode = "QUATERNION"
        ob.rotation_quaternion = q
        ob.location = loc
        bpy.context.scene.collection.objects.link(ob)
        code = colour_for(key)
        mat, mparams = part_material(rng, code, ldc, key)
        nslots = 1 + len(lib.info[key]["fixed"])
        for s in range(nslots):
            ob.material_slots[s].link = "OBJECT"
            if s == 0:
                ob.material_slots[s].material = mat
            else:
                fx = lib.info[key]["fixed"][s - 1]["colour"]
                ob.material_slots[s].material = part_material(rng, fx, ldc, key)[0]
        iid = i + 1
        ob.color = ((iid % 256) / 255.0, ((iid // 256) % 256) / 255.0, (iid // 65536) / 255.0, 1.0)
        objs.append(ob)
        infos.append({"id": iid, "part": key, "colour": code, "initial_pose": pose0, "roughness": mparams["roughness"]})

    # ---- physics
    tb = time.perf_counter()
    collider_me = bpy.data.meshes.new("collider")
    Rr = 150.0
    collider_me.from_pydata([(-Rr, -Rr, -1), (Rr, -Rr, -1), (Rr, Rr, -1), (-Rr, Rr, -1), (-Rr, -Rr, 1), (Rr, -Rr, 1), (Rr, Rr, 1), (-Rr, Rr, 1)], [],
                            [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
    collider = bpy.data.objects.new("collider", collider_me)
    collider.location = (0, 0, -1)   # Bullet box shapes are centred on the object origin: top face at z = 0
    collider.hide_render = True
    scene.collection.objects.link(collider)
    frames = 200 if crowded else 120
    settle = 60                   # extra frames with strong damping: rolling / sliding parts come to rest
    total_frames = frames + settle
    bpy.ops.rigidbody.world_add()
    rbw = scene.rigidbody_world
    rbw.substeps_per_frame = 10
    rbw.solver_iterations = 20
    rbw.use_split_impulse = True
    scene.frame_start, scene.frame_end = 1, total_frames
    rbw.point_cache.frame_start, rbw.point_cache.frame_end = 1, total_frames
    with bpy.context.temp_override(selected_objects=objs + [collider], active_object=objs[0], object=objs[0]):
        bpy.ops.rigidbody.objects_add(type="ACTIVE")
    collider.rigid_body.type = "PASSIVE"
    collider.rigid_body.collision_shape = "BOX"
    collider.rigid_body.friction = 0.7
    for ob in objs:
        rb = ob.rigid_body
        rb.collision_shape = "CONVEX_HULL"
        rb.use_margin = True
        rb.collision_margin = 0.0008
        rb.friction = 0.55
        rb.restitution = 0.05
        rb.linear_damping = 0.15
        rb.angular_damping = 0.35
        rb.mass = max(0.02, foot(ob.data.name[5:]) * 2.0)
        # damping is animated: normal during the drop, very high during the settle phase
        rb.linear_damping, rb.angular_damping = 0.15, 0.35
        rb.keyframe_insert("linear_damping", frame=frames)
        rb.keyframe_insert("angular_damping", frame=frames)
        rb.linear_damping, rb.angular_damping = 0.95, 0.98
        rb.keyframe_insert("linear_damping", frame=frames + 10)
        rb.keyframe_insert("angular_damping", frame=frames + 10)
    scene.frame_set(1)
    snap = {}
    for f in range(2, total_frames + 1):
        scene.frame_set(f)
        if f == total_frames - 10:
            dg = bpy.context.evaluated_depsgraph_get()
            snap = {ob.name: ob.evaluated_get(dg).matrix_world.translation.copy() for ob in objs}
    frames = total_frames
    dg = bpy.context.evaluated_depsgraph_get()
    finals = [ob.evaluated_get(dg).matrix_world.copy() for ob in objs]
    motion = [float((m.translation - snap[ob.name]).length) / S for ob, m in zip(objs, finals)]   # LDU over last 10 frames
    bpy.ops.rigidbody.world_remove()
    bpy.data.objects.remove(collider, do_unlink=True)
    for ob, m in zip(objs, finals):
        ob.matrix_world = m
    minz = [float(min((m @ Vector(v)).z for v in lib.verts[ob.data.name[5:]][::7])) / S for ob, m in zip(objs, finals)]
    t_sim = time.perf_counter() - tb

    # ---- light, background
    mats = [k for k, v in manifest["materials"].items() if v["split"] == split]
    fam_w = sd["family_weights"]
    fams = sorted({manifest["materials"][k]["family"] for k in mats})
    fam = rng.choices(fams, weights=[fam_w.get(f, 0.1) for f in fams])[0]
    mat_name = rng.choice([k for k in mats if manifest["materials"][k]["family"] == fam])
    ground, gparams = make_ground(rng, mat_name, manifest["materials"][mat_name])
    hdris = sorted(k for k, v in manifest["hdris"].items() if v["split"] == split)
    hdri = rng.choice(hdris)
    hpath = ASSETS / manifest["hdris"][hdri]["file"]
    l_eff = hdri_irradiance(hpath, hdri_cache)
    level = band(rng, sd["env_level"])
    strength = level / max(l_eff, 1e-4)
    env_rot = rng.uniform(0, 360)
    make_world(scene, hpath, strength, env_rot)
    lamp = None
    if rng.random() < sd["lamp_prob"]:
        cct = band(rng, sd["cct_k"])
        ratio = band(rng, sd["lamp_ratio"])
        height = rng.uniform(1.5, 2.5) / REAL
        off = rng.uniform(0, 1.0) / REAL
        ang = rng.uniform(0, 2 * math.pi)
        size = rng.uniform(0.3, 1.0) / REAL
        power = ratio * math.pi * math.pi * level * height * height
        ld = bpy.data.lights.new("lamp", "AREA")
        ld.shape = "DISK"
        ld.size = size
        ld.energy = power
        ld.use_temperature = True
        ld.temperature = cct
        lob = bpy.data.objects.new("lamp", ld)
        lob.location = (off * math.cos(ang), off * math.sin(ang), height)
        scene.collection.objects.link(lob)
        lamp = {"cct_k": round(cct), "ratio_to_env": round(ratio, 3), "height_m_real": round(height * REAL, 3),
                "offset_m_real": round(off * REAL, 3), "size_m_real": round(size * REAL, 3), "power_w": round(power, 1)}
    exposure = 0.0   # exposure is applied by the phone auto-exposure in post.py
    t_build = time.perf_counter() - t0 - t_sim

    # ---- beauty render
    raw = out_dir / setname / "raw" / f"{n:06d}"
    raw.mkdir(parents=True, exist_ok=True)
    tr = time.perf_counter()
    scene.render.filepath = str(raw / "beauty.exr")
    bpy.ops.render.render(write_still=True)
    t_render = time.perf_counter() - tr

    # ---- id render: 1 sample at the pixel centre, flat emission = object colour, Raw view
    ti = time.perf_counter()
    c = scene.cycles
    c.samples = 1
    c.use_adaptive_sampling = False
    c.use_denoising = False
    c.pixel_filter_type = "BOX"
    c.filter_width = 0.01
    c.max_bounces = 0
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Raw"
    scene.view_settings.exposure = 0.0
    im = scene.render.image_settings
    im.file_format = "PNG"
    im.color_mode = "RGB"
    im.color_depth = "8"
    im.compression = 15
    ground.hide_render = True
    bpy.context.view_layer.material_override = id_override_material()
    black = bpy.data.worlds.new("black")
    black.use_nodes = True
    black.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.0
    bpy.context.view_layer.world_override = black
    if lamp is not None:
        bpy.data.objects["lamp"].hide_render = True
    scene.render.filepath = str(raw / "id.png")
    bpy.ops.render.render(write_still=True)
    t_id = time.perf_counter() - ti

    cam_m = [list(r) for r in cam_ob.matrix_world]
    for info, ob, mv, mz in zip(infos, objs, motion, minz):
        info["matrix"] = [list(r) for r in ob.matrix_world]
        info["motion_last10_ldu"] = round(mv, 3)
        info["min_z_ldu"] = round(mz, 3)
    record = {
        "n": n, "set": setname, "split": split, "subset": subset, "seed": seed, "width": W, "height": H,
        "units": {"metres_per_ldu": S, "ldraw_to_blender": "(X, Z, -Y) * 0.01"},
        "camera": {"aspect": aspect, "fov_long_deg": round(fov_long, 2), "fov": round(intr["fov_v"], 2), "fov_h": round(intr["fov_h"], 2),
                   "tilt_deg": round(tilt, 2), "yaw": round(yaw, 2), "px_per_stud": round(pps, 2),
                   "distance_ldu": round(intr["distance_m"] / S), "fx": intr["fx"], "fy": intr["fy"], "cx": intr["cx"], "cy": intr["cy"],
                   "matrix_world": cam_m, "layout": layout},
        "light": {"hdri": hdri, "env_level": round(level, 3), "hdri_mean_upper": round(l_eff, 4), "env_strength": round(strength, 4),
                  "env_rotation_deg": round(env_rot, 1), "exposure_ev": round(exposure, 3), "lamp": lamp},
        "background": {"family": fam, "params": gparams},
        "render": {"engine": "CYCLES", "device": "METAL", "samples": samples, "adaptive_threshold": 0.03, "denoiser": "OPENIMAGEDENOISE",
                   "beauty": "linear EXR, phone pipeline in post.py", "sim_frames": frames},
        "instances": infos,
        "timings": {"build_s": round(t_build, 3), "sim_s": round(t_sim, 3), "render_s": round(t_render, 3), "id_render_s": round(t_id, 3)},
    }
    (raw / "scene.json").write_text(json.dumps(record), encoding="utf-8")
    (raw / "DONE").write_text("ok")
    return record


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    import argparse

    ap = argparse.ArgumentParser()
    ap.add_argument("--set", required=True)
    ap.add_argument("--indices", required=True, help="comma list or a:b range")
    ap.add_argument("--out", default=str(ROOT / "data" / "synth-bl"))
    ap.add_argument("--samples", type=int, default=64)
    args = ap.parse_args(argv)
    if ":" in args.indices:
        a, b = args.indices.split(":")
        idx = list(range(int(a), int(b)))
    else:
        idx = [int(x) for x in args.indices.split(",") if x]
    manifest = json.loads((ASSETS / "MANIFEST.json").read_text())
    cache_path = ASSETS / "hdri_stats.json"
    hdri_cache = json.loads(cache_path.read_text()) if cache_path.exists() else {}
    lib = PartLib()
    ldc = parse_ldconfig()
    out = Path(args.out)
    for n in idx:
        if (out / args.set / "raw" / f"{n:06d}" / "DONE").exists() or (out / args.set / "meta" / f"{n:06d}.json").exists():
            continue
        rec = build_image(n, args.set, lib, ldc, manifest, hdri_cache, args.samples, out)
        t = rec["timings"]
        print(f"[blender] {args.set} {n:06d}: parts={len(rec['instances'])} build={t['build_s']:.1f}s sim={t['sim_s']:.1f}s "
              f"render={t['render_s']:.1f}s id={t['id_render_s']:.1f}s", flush=True)
        try:
            cache_path.write_text(json.dumps(hdri_cache, indent=1))
        except OSError:
            pass


if __name__ == "__main__":
    main()
