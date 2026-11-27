"""Build catalog/parts.json, catalog/colours.json and the mesh pack web/public/meshes/
from the in-repo LDraw subset (ldraw/, made by copy_subset.py).

    python3 tools/ldraw/build_catalog.py
    python3 tools/ldraw/build_catalog.py --distractors render/synth/distractors.txt --out render/synth/distractors
        (only builds the distractor mesh pack for synthetic data; catalogue outputs untouched)
"""

from __future__ import annotations

import json
import os
import re
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from catalog_def import COLOURS, PARTS  # noqa: E402
from ldraw import Library  # noqa: E402
from measure import measure  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(HERE))
LDRAW = os.path.join(ROOT, "ldraw")
CATALOG = os.path.join(ROOT, "catalog")
MESHES = os.path.join(ROOT, "web", "public", "meshes")


def read_colours(path: str) -> dict[int, dict]:
    out = {}
    pat = re.compile(r"^0\s+!COLOUR\s+(\S+)\s+CODE\s+(\d+)\s+VALUE\s+(#[0-9A-Fa-f]{6})\s+EDGE\s+(#[0-9A-Fa-f]{6})")
    with open(path, encoding="utf-8", errors="replace") as fh:
        for line in fh:
            m = pat.match(line.strip())
            if m:
                out[int(m.group(2))] = {"name": m.group(1), "rgb": m.group(3).upper(), "edge": m.group(4).upper()}
    return out


def compact_json(doc: dict) -> str:
    """Pretty JSON, but every list entry / dict value of the top-level collection on one line."""
    def one(v):
        return json.dumps(v, ensure_ascii=False, separators=(",", ":"))

    lines = ["{"]
    keys = list(doc)
    for k_i, k in enumerate(keys):
        v = doc[k]
        end = "," if k_i < len(keys) - 1 else ""
        if isinstance(v, list):
            lines.append(f' "{k}": [')
            for i, item in enumerate(v):
                lines.append("  " + one(item) + ("," if i < len(v) - 1 else ""))
            lines.append(" ]" + end)
        elif isinstance(v, dict):
            lines.append(f' "{k}": {{')
            items = list(v.items())
            for i, (kk, item) in enumerate(items):
                lines.append(f"  {one(kk)}: " + one(item) + ("," if i < len(items) - 1 else ""))
            lines.append(" }" + end)
        else:
            lines.append(f" {one(k)}: {one(v)}{end}")
    lines.append("}")
    return "\n".join(lines) + "\n"


def num3(v: float):
    v = round(v, 3)
    return int(v) if v == int(v) else v


def cells_sorted(cells):
    return sorted([list(c) for c in cells], key=lambda c: (c[1], c[0]))


def pack_mesh(fl: dict, pid: str) -> tuple[bytearray, dict]:
    """Mesh-pack entry of a flattened part: colour-16 triangles first, then fixed colours grouped."""
    tris = fl["tris"]
    main_t = [t for t in tris if t[0] == 16]
    fixed_cols = sorted({t[0] for t in tris if t[0] != 16})
    fixed, ordered = [], list(main_t)
    for c in fixed_cols:
        group = [t for t in tris if t[0] == c]
        fixed.append({"colour": c, "start": len(ordered), "count": len(group)})
        ordered.extend(group)
    edges = fl["lines"]
    buf = bytearray()
    mn, mx = [1e9] * 3, [-1e9] * 3
    for t in ordered:
        for v in t[1:4]:
            buf += struct.pack("<3f", *v)
            for k in range(3):
                mn[k] = min(mn[k], v[k])
                mx[k] = max(mx[k], v[k])
    for e in edges:
        buf += struct.pack("<3f", *e[1]) + struct.pack("<3f", *e[2])
    info = {
        "file": f"{pid}.bin",
        "tris": len(ordered),
        "edges": len(edges),
        "fixed": fixed,
        "bounds": {"min": [num3(v) for v in mn], "max": [num3(v) for v in mx]},
    }
    return buf, info


def build_distractors(list_path: str, out_dir: str) -> int:
    """Mesh pack (same format as web/public/meshes) for non-catalogue distractor parts.

    Writes only into out_dir; the catalogue outputs are not touched. Index entries carry two
    extra fields: "ldraw" (file used) and "name" (LDraw title), plus "group" and "colours"
    (colour hint from the list: list of LDraw codes or "any").
    """
    lib = Library(LDRAW, None)
    os.makedirs(out_dir, exist_ok=True)
    index = {}
    with open(list_path, encoding="utf-8") as fh:
        rows = [ln.split("#", 1)[0].split() for ln in fh]
    total = 0
    for tok in rows:
        if len(tok) < 2:
            continue
        pid, stem = tok[0], tok[1]
        group = tok[2] if len(tok) > 2 else "misc"
        hint = tok[3] if len(tok) > 3 else "any"
        fname = lib.resolve_moved(stem)
        fl = lib.flatten(fname)
        buf, info = pack_mesh(fl, pid)
        with open(os.path.join(out_dir, f"{pid}.bin"), "wb") as fh:
            fh.write(buf)
        info["ldraw"] = fname
        info["name"] = lib.load(fname).title
        info["group"] = group
        info["colours"] = "any" if hint == "any" else [int(c) for c in hint.split(",")]
        index[pid] = info
        total += len(buf)
        print(f"{pid:10} {fname:14} {info['tris']:6} tris {info['edges']:6} edges  {info['name']}")
    with open(os.path.join(out_dir, "index.json"), "w", encoding="utf-8") as fh:
        fh.write(compact_json({"version": 1, "units": "LDU", "parts": index}))
    print(f"\n{len(index)} distractor parts, {total / 1e6:.2f} MB -> {out_dir}")
    return 0


def main() -> int:
    args = sys.argv[1:]
    if "--distractors" in args:
        lst = args[args.index("--distractors") + 1]
        out = args[args.index("--out") + 1] if "--out" in args else os.path.join(ROOT, "render", "synth", "distractors")
        return build_distractors(os.path.abspath(lst), os.path.abspath(out))
    if not os.path.isdir(os.path.join(LDRAW, "parts")):
        print("ldraw/ subset missing: run python3 tools/ldraw/copy_subset.py", file=sys.stderr)
        return 2
    shadow = os.path.join(LDRAW, "shadow")
    lib = Library(LDRAW, shadow if os.path.isdir(shadow) else None)
    os.makedirs(CATALOG, exist_ok=True)
    os.makedirs(MESHES, exist_ok=True)

    parts_out, index = [], {}
    total_tris = total_edges = total_bytes = 0
    problems = []
    print(f"{'id':6} {'ldraw':11} {'wxdxh':7} {'cells':>5} {'top':>4} {'bot':>4} {'src(top/bottom)':16} {'tris':>6} {'edges':>6}")
    for pid, stem, kind, rank, name_zh, name_en in PARTS:
        fname = lib.resolve_moved(stem + ".dat")
        m = measure(lib, fname)
        has_shadow = m["n_snaps"] > 0
        if has_shadow and m["shadow_top"] == m["geo_top"]:
            top, src_top = m["shadow_top"], "shadow"
        else:
            top, src_top = m["geo_top"], "geometry"
            if has_shadow:
                problems.append(f"{pid}: top shadow {m['shadow_top']} != geometry {m['geo_top']} (geometry used)")
        if has_shadow and m["shadow_bottom"]:
            bottom, src_bot = m["shadow_bottom"], "shadow"
            if m["shadow_bottom"] != m["geo_bottom"]:
                problems.append(f"{pid}: bottom shadow {m['shadow_bottom']} != geometry rule {m['geo_bottom']} (shadow used)")
        else:
            bottom, src_bot = m["geo_bottom"], "rule"
        for n in m["notes"]:
            problems.append(f"{pid}: {n}")
        entry = {
            "id": pid,
            "ldraw": fname,
            "name_zh": name_zh,
            "name_en": name_en,
            "kind": kind,
            "rank": rank,
            "w": m["w"], "d": m["d"], "h": m["h"],
            "cells": cells_sorted(m["cells"]),
            "top": cells_sorted(top),
            "bottom": cells_sorted(bottom),
            "bbox": m["bbox"],
            "source": {"top": src_top, "bottom": src_bot},
        }
        cs = {tuple(c) for c in entry["cells"]}
        for key in ("top", "bottom"):
            if not {tuple(c) for c in entry[key]} <= cs:
                problems.append(f"{pid}: {key} cells outside occupied cells")
        if not entry["cells"]:
            problems.append(f"{pid}: no occupied cells")
        parts_out.append(entry)

        # ---- mesh: colour-16 triangles first, then fixed colours grouped
        buf, index[pid] = pack_mesh(m["flat"], pid)
        with open(os.path.join(MESHES, f"{pid}.bin"), "wb") as fh:
            fh.write(buf)
        ordered_n, edges_n = index[pid]["tris"], index[pid]["edges"]
        total_tris += ordered_n
        total_edges += edges_n
        total_bytes += len(buf)
        print(f"{pid:6} {fname:11} {m['w']}x{m['d']}x{m['h']:<3} {len(entry['cells']):5} {len(top):4} {len(bottom):4} "
              f"{src_top + '/' + src_bot:16} {ordered_n:6} {edges_n:6}")

    with open(os.path.join(CATALOG, "parts.json"), "w", encoding="utf-8") as fh:
        fh.write(compact_json({"version": 1, "parts": parts_out}))
    with open(os.path.join(MESHES, "index.json"), "w", encoding="utf-8") as fh:
        fh.write(compact_json({"version": 1, "units": "LDU", "parts": index}))

    cfg = read_colours(os.path.join(LDRAW, "LDConfig.ldr"))
    cols = []
    for code, zh in COLOURS:
        c = cfg[code]
        cols.append({"code": code, "name_zh": zh, "name_en": c["name"].replace("_", " "),
                     "rgb": c["rgb"], "edge": c["edge"]})
    with open(os.path.join(CATALOG, "colours.json"), "w", encoding="utf-8") as fh:
        fh.write(compact_json({"version": 1, "colours": cols}))

    print(f"\n{len(parts_out)} parts, {total_tris} triangles, {total_edges} edge segments, "
          f"mesh pack {total_bytes / 1e6:.2f} MB ({total_bytes} bytes) in {MESHES}")
    print(f"{len(cols)} colours -> catalog/colours.json")
    if problems:
        print("\nnotes:")
        for p in problems:
            print("  " + p)
    return 0


if __name__ == "__main__":
    sys.exit(main())
