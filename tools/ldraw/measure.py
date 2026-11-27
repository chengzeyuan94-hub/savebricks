"""Measure catalogue fields (footprint, height, top studs, bottom anti-studs) of a flattened part."""

from __future__ import annotations

import math

from ldraw import Library, norm_name

# Stud primitives that sit on top of a part (studs). Everything they contain is excluded from
# the body box.  stud2s2*/the inner parts of open studs are listed too: they only exist inside
# an open stud and never extend the body.
TOP_STUD_PRIMS = {
    "stud.dat", "stud2.dat", "stud2a.dat", "stud6.dat", "stud6a.dat", "stud10.dat",
    "stud13.dat", "stud15.dat", "stud2s2.dat", "stud2s2e.dat",
}
# Same primitives in the low-resolution / high-resolution sub folders.
TOP_STUD_PRIMS |= {"8/" + n for n in TOP_STUD_PRIMS} | {"48/" + n for n in TOP_STUD_PRIMS}
# Primitives used as stud ORIGIN markers on top (cross-check of the shadow data).
TOP_MARKERS = {"stud.dat", "stud2.dat", "stud2a.dat", "stud6.dat", "stud6a.dat", "stud10.dat",
               "stud13.dat", "stud15.dat"}
# Bottom tubes / posts (anti-stud geometry) -- informational only.
BOTTOM_PRIMS = {"stud3.dat", "stud3a.dat", "stud4.dat", "stud4a.dat", "stud4o.dat",
                "stud4od.dat", "stud4s.dat"}

EPS = 0.6


def _num(v: float):
    v = round(v, 1)
    return int(v) if v == int(v) else v


def is_top_stud(name: str) -> bool:
    return norm_name(name) in TOP_STUD_PRIMS


def _cell_of(v, lo, n):
    """Index of the 20-LDU cell whose centre is within 2 LDU of v, else None."""
    i = math.floor((v - lo) / 20.0)
    if 0 <= i < n and abs(v - (lo + 20 * i + 10)) < 2.0:
        return i
    return None


def _point_in_tri_xz(px, pz, a, b, c):
    def s(p, q, r):
        return (p[0] - r[0]) * (q[2] - r[2]) - (q[0] - r[0]) * (p[2] - r[2])

    pt = (px, 0, pz)
    d1, d2, d3 = s(pt, a, b), s(pt, b, c), s(pt, c, a)
    area = abs(s(a, b, c))
    if area < 1e-6:
        return False
    neg = d1 < -1e-9 or d2 < -1e-9 or d3 < -1e-9
    pos = d1 > 1e-9 or d2 > 1e-9 or d3 > 1e-9
    return not (neg and pos)


def _y_on_tri(px, pz, a, b, c):
    # barycentric interpolation of y over the XZ projection
    det = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])
    if abs(det) < 1e-9:
        return None
    l1 = ((b[2] - c[2]) * (px - c[0]) + (c[0] - b[0]) * (pz - c[2])) / det
    l2 = ((c[2] - a[2]) * (px - c[0]) + (a[0] - c[0]) * (pz - c[2])) / det
    l3 = 1 - l1 - l2
    return l1 * a[1] + l2 * b[1] + l3 * c[1]


def _seg_hits_box(p, q, x0, x1, z0, z1):
    """Liang-Barsky clip of segment pq (XZ) against an open box."""
    t0, t1 = 0.0, 1.0
    dx, dz = q[0] - p[0], q[2] - p[2]
    for pp, qq in ((-dx, p[0] - x0), (dx, x1 - p[0]), (-dz, p[2] - z0), (dz, z1 - p[2])):
        if abs(pp) < 1e-12:
            if qq <= 0:
                return False
        else:
            t = qq / pp
            if pp < 0:
                t0 = max(t0, t)
            else:
                t1 = min(t1, t)
            if t0 >= t1:
                return False
    return True


def snap_openings(s):
    """(position, facing) of the open ends of a female snap cylinder."""
    ax = s.axis
    al = math.sqrt(ax[0] ** 2 + ax[1] ** 2 + ax[2] ** 2) or 1.0
    up = (ax[0] / al, ax[1] / al, ax[2] / al)          # world dir of local +Y
    ext = (-up[0], -up[1], -up[2])                      # cylinder runs along local -Y
    length = s.length
    start = s.origin
    if s.center:
        start = tuple(start[k] - ext[k] * length / 2 for k in range(3))
    end = tuple(start[k] + ext[k] * length for k in range(3))
    first_r = s.secs[0][1] if s.secs else 0
    last_r = s.secs[-1][1] if s.secs else 0
    out = []
    if s.caps in ("one", "b", "none"):
        out.append((start, up, first_r))     # opening at the start, facing local +Y
    if s.caps in ("a", "none"):
        out.append((end, ext, last_r))       # opening at the end, facing local -Y
    return out


def measure(lib: Library, name: str) -> dict:
    fl = lib.flatten(name, is_stud=is_top_stud)
    body = [t for t in fl["tris"] if t[4] is None]
    xs = [v[0] for t in body for v in t[1:4]]
    ys = [v[1] for t in body for v in t[1:4]]
    zs = [v[2] for t in body for v in t[1:4]]
    minx, maxx, miny, maxy, minz, maxz = min(xs), max(xs), min(ys), max(ys), min(zs), max(zs)
    w = round((maxx - minx) / 20.0)
    d = round((maxz - minz) / 20.0)
    h = round((maxy - miny) / 8.0)
    notes = []
    for label, ext, unit in (("X", maxx - minx, 20.0), ("Z", maxz - minz, 20.0), ("Y", maxy - miny, 8.0)):
        if abs(ext - round(ext / unit) * unit) > 0.5:
            notes.append(f"body {label} extent {ext:.2f} LDU is not a multiple of {unit:g}")
    top_y_adj = maxy - 8 * h  # body top used for placement so that the bottom lands exactly

    # occupied cells: cell centre covered by the body's top-view projection
    cells = []
    for j in range(d):
        for i in range(w):
            cx, cz = minx + 20 * i + 10, minz + 20 * j + 10
            # centre plus four inner points: hollow studs / bar holes can leave the very
            # centre uncovered (3062b, 59900 have a through hole)
            pts = [(cx, cz)] + [(cx + a, cz + b) for a in (-6, 6) for b in (-6, 6)]
            if any(_point_in_tri_xz(px, pz, t[1], t[2], t[3]) for px, pz in pts for t in fl["tris"]):
                cells.append([i, j])

    # ---- top studs: geometry (stud primitive origins)
    geo_top = set()
    for ref, m, tag in fl["prims"]:
        if tag is not None or norm_name(ref) not in TOP_MARKERS:
            continue
        ox, oy, oz = m[9], m[10], m[11]
        updir = (-m[1], -m[4], -m[7])  # world dir of primitive's local -Y
        if updir[1] > -0.99 or abs(oy - miny) > EPS:
            if abs(oy - miny) > EPS:
                notes.append(f"stud primitive {ref} at y={oy:g} is not at the body top y={miny:g} (ignored)")
            continue
        i, j = _cell_of(ox, minx, w), _cell_of(oz, minz, d)
        if i is not None and j is not None:
            geo_top.add((i, j))

    # ---- shadow snaps
    snaps = lib.snaps(name)
    sh_top, sh_bottom = set(), set()
    for s in snaps:
        if s.gender == "M":
            al = math.sqrt(sum(a * a for a in s.axis)) or 1
            if s.axis[1] / al < 0.99:           # local +Y must be world +Y (cylinder runs up)
                continue
            y = s.origin[1] + (s.length / 2 if s.center else 0.0)
            for shape, r, ln in s.secs:         # walk the sections upwards
                if abs(r - 6) < 0.01 and abs(y - miny) <= EPS:
                    i, j = _cell_of(s.origin[0], minx, w), _cell_of(s.origin[2], minz, d)
                    if i is not None and j is not None:
                        sh_top.add((i, j))
                y -= ln
        else:
            for pos, facing, r in snap_openings(s):
                if facing[1] < 0.99 or abs(r - 6) > 0.6:
                    continue                    # must face down, stud-sized
                if abs(pos[1] - maxy) > EPS:
                    continue                    # must open at the body bottom
                i, j = _cell_of(pos[0], minx, w), _cell_of(pos[2], minz, d)
                if i is not None and j is not None:
                    sh_bottom.add((i, j))

    # ---- bottom: geometry rule (hollow of >= 4 LDU above the bottom at the cell centre and
    # body rim at the bottom level inside the cell)
    geo_bottom = set()
    for j in range(d):
        for i in range(w):
            if [i, j] not in cells:
                continue
            cx, cz = minx + 20 * i + 10, minz + 20 * j + 10
            hit = -1e9
            for t in body:
                if _point_in_tri_xz(cx, cz, t[1], t[2], t[3]):
                    y = _y_on_tri(cx, cz, t[1], t[2], t[3])
                    if y is not None:
                        hit = max(hit, y)
            if hit > maxy - 3.9:
                continue
            x0, x1, z0, z1 = cx - 9, cx + 9, cz - 9, cz + 9
            rim = False
            for t in body:
                vs = [v for v in t[1:4] if abs(v[1] - maxy) < 0.3]
                for a in range(len(vs)):
                    for b in range(a + 1, len(vs)):
                        if _seg_hits_box(vs[a], vs[b], x0, x1, z0, z1):
                            rim = True
                            break
                    if rim:
                        break
                if rim:
                    break
            if rim:
                geo_bottom.add((i, j))

    return {
        "w": w, "d": d, "h": h,
        "raw": {"minX": minx, "maxX": maxx, "minY": miny, "maxY": maxy, "minZ": minz, "maxZ": maxz},
        "bbox": {"minX": _num(minx), "minZ": _num(minz), "topY": _num(top_y_adj)},
        "cells": cells,
        "geo_top": sorted(geo_top), "shadow_top": sorted(sh_top),
        "geo_bottom": sorted(geo_bottom), "shadow_bottom": sorted(sh_bottom),
        "n_snaps": len(snaps),
        "notes": notes,
        "flat": fl,
    }
