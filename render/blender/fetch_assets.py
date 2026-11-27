"""Download the CC0 ground materials and indoor HDRIs used by the Blender generator.

    .venv/bin/python render/blender/fetch_assets.py

Everything goes to render/blender/assets/ (gitignored); MANIFEST.json records for each asset
its source URL, author(s), licence and which split (train/test) uses it. Train and test never
share a material or an HDRI. Stdlib only.
"""

from __future__ import annotations

import io
import json
import sys
import time
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent / "assets"

# (asset id, source, family, split). Families: wood (table tops), floor (laminate / tiles),
# carpet, cloth (towels, bed sheets, clothes), paper (paper / cardboard), plastic (storage bins).
MATERIALS = [
    ("wood_table_001", "polyhaven", "wood", "train"),
    ("oak_veneer_01", "polyhaven", "wood", "train"),
    ("dark_wood", "polyhaven", "wood", "train"),
    ("laminate_floor_02", "polyhaven", "floor", "train"),
    ("floor_tiles_06", "polyhaven", "floor", "train"),
    ("dirty_carpet", "polyhaven", "carpet", "train"),
    ("Carpet012", "ambientcg", "carpet", "train"),
    ("terry_cloth", "polyhaven", "cloth", "train"),
    ("cotton_jersey", "polyhaven", "cloth", "train"),
    ("rough_linen", "polyhaven", "cloth", "train"),
    ("Paper001", "ambientcg", "paper", "train"),
    ("Cardboard001", "ambientcg", "paper", "train"),
    ("Plastic010", "ambientcg", "plastic", "train"),
    ("Plastic006", "ambientcg", "plastic", "train"),
    # held out
    ("kitchen_wood", "polyhaven", "wood", "test"),
    ("plank_flooring", "polyhaven", "floor", "test"),
    ("interior_tiles", "polyhaven", "floor", "test"),
    ("Carpet016", "ambientcg", "carpet", "test"),
    ("waffle_pique_cotton", "polyhaven", "cloth", "test"),
    ("denim_fabric", "polyhaven", "cloth", "test"),
    ("Cardboard003", "ambientcg", "paper", "test"),
    ("Plastic013A", "ambientcg", "plastic", "test"),
]

HDRIS = [
    ("hotel_room", "train"), ("lythwood_room", "train"), ("comfy_cafe", "train"), ("reading_room", "train"),
    ("en_suite", "train"), ("old_room", "train"), ("art_studio", "train"), ("kiara_interior", "train"),
    ("cabin", "train"), ("fireplace", "train"),
    ("empty_play_room", "test"), ("modern_bathroom", "test"), ("pine_attic", "test"), ("relax_inn_seaview_suite", "test"),
]

UA = {"User-Agent": "savebrick-asset-fetch/1.0 (offline research; CC0 assets)"}


def get(url: str, tries: int = 5) -> bytes:
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.read()
        except Exception as exc:  # network hiccups: retry
            print(f"  retry {i + 1} {url}: {exc}", flush=True)
            time.sleep(3 + 3 * i)
    raise RuntimeError(f"download failed: {url}")


def polyhaven_info(asset: str) -> dict:
    return json.loads(get(f"https://api.polyhaven.com/info/{asset}"))


def fetch_polyhaven_texture(asset: str, out: Path) -> dict:
    files = json.loads(get(f"https://api.polyhaven.com/files/{asset}"))
    maps = {"albedo": "Diffuse", "roughness": "Rough", "normal": "nor_gl"}
    for key, name in maps.items():
        target = out / f"{key}.jpg"
        if not target.exists():
            url = files[name]["2k"]["jpg"]["url"]
            target.write_bytes(get(url))
    info = polyhaven_info(asset)
    return {
        "source_url": f"https://polyhaven.com/a/{asset}",
        "authors": sorted(info.get("authors", {}).keys()),
        "licence": "CC0 1.0",
        "dimensions_mm": info.get("dimensions"),
        "resolution": "2k jpg",
    }


def fetch_ambientcg(asset: str, out: Path) -> dict:
    want = {"albedo": "_Color.jpg", "roughness": "_Roughness.jpg", "normal": "_NormalGL.jpg"}
    if not all((out / f"{k}.jpg").exists() for k in want):
        data = get(f"https://ambientcg.com/get?file={asset}_2K-JPG.zip")
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            for key, suffix in want.items():
                name = next(n for n in z.namelist() if n.endswith(suffix))
                (out / f"{key}.jpg").write_bytes(z.read(name))
    return {
        "source_url": f"https://ambientcg.com/view?id={asset}",
        "authors": ["Lennart Demes (ambientCG)"],
        "licence": "CC0 1.0",
        "resolution": "2K-JPG",
    }


def fetch_hdri(asset: str, out: Path) -> dict:
    target = out / f"{asset}_2k.hdr"
    if not target.exists():
        files = json.loads(get(f"https://api.polyhaven.com/files/{asset}"))
        target.write_bytes(get(files["hdri"]["2k"]["hdr"]["url"]))
    info = polyhaven_info(asset)
    return {
        "file": str(target.relative_to(ROOT)),
        "source_url": f"https://polyhaven.com/a/{asset}",
        "authors": sorted(info.get("authors", {}).keys()),
        "licence": "CC0 1.0",
        "resolution": "2k hdr",
    }


def main() -> None:
    ROOT.mkdir(parents=True, exist_ok=True)
    manifest_path = ROOT / "MANIFEST.json"
    manifest = {"materials": {}, "hdris": {}, "note": "All assets CC0 1.0 (Poly Haven, ambientCG). Train and test splits never share an asset."}
    for asset, source, family, split in MATERIALS:
        out = ROOT / "materials" / asset
        out.mkdir(parents=True, exist_ok=True)
        print(f"[assets] material {asset} ({source})", flush=True)
        meta = fetch_polyhaven_texture(asset, out) if source == "polyhaven" else fetch_ambientcg(asset, out)
        manifest["materials"][asset] = {"family": family, "split": split, "source": source, "dir": f"materials/{asset}"} | meta
    for asset, split in HDRIS:
        out = ROOT / "hdri"
        out.mkdir(parents=True, exist_ok=True)
        print(f"[assets] hdri {asset}", flush=True)
        manifest["hdris"][asset] = {"split": split, "source": "polyhaven"} | fetch_hdri(asset, out)
    manifest_path.write_text(json.dumps(manifest, indent=1, ensure_ascii=False), encoding="utf-8")
    total = sum(p.stat().st_size for p in ROOT.rglob("*") if p.is_file())
    print(f"[assets] done: {len(manifest['materials'])} materials, {len(manifest['hdris'])} HDRIs, {total / 1e6:.0f} MB", flush=True)


if __name__ == "__main__":
    sys.exit(main())
