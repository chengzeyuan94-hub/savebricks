"""Minimal LDraw library reader and part flattener (stdlib only, own implementation).

Supports what the catalogue needs:
  * type 1 sub-file references with full 3x4 transforms (applied recursively),
  * type 2 edge lines, type 3 triangles, type 4 quads (split into two triangles),
  * type 5 conditional lines are dropped, BFC statements are ignored,
  * colour 16 inherits the parent's colour, colour 24 the parent's edge colour,
  * "~Moved to XXX" stubs (they are plain type-1 references, followed naturally;
    ``resolve_moved`` reports the final target),
  * LDCad Shadow library SNAP_CYL / SNAP_CLEAR / SNAP_INCL meta data, merged per file.

Search order for a reference name ``n`` (lower case, backslashes -> slashes):
``parts/n``, ``p/n``.  Thereby ``s/xxx.dat`` lands in ``parts/s/`` and ``48/xxx.dat`` /
``8/xxx.dat`` land in ``p/48/`` / ``p/8/`` only when the reference spells that prefix.
"""

from __future__ import annotations

import math
import os
import re
from dataclasses import dataclass, field

IDENTITY = (1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0)
# Matrix layout: (a b c d e f g h i x y z) -- rotation row-major + translation.


def mat_mul(m: tuple, n: tuple) -> tuple:
    """Return m * n (apply n first, then m)."""
    a = m
    b = n
    r = [0.0] * 12
    for i in range(3):
        for j in range(3):
            r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]
        r[9 + i] = a[i * 3] * b[9] + a[i * 3 + 1] * b[10] + a[i * 3 + 2] * b[11] + a[9 + i]
    return tuple(r)


def apply(m: tuple, p) -> tuple:
    x, y, z = p
    return (
        m[0] * x + m[1] * y + m[2] * z + m[9],
        m[3] * x + m[4] * y + m[5] * z + m[10],
        m[6] * x + m[7] * y + m[8] * z + m[11],
    )


def apply_dir(m: tuple, p) -> tuple:
    x, y, z = p
    return (
        m[0] * x + m[1] * y + m[2] * z,
        m[3] * x + m[4] * y + m[5] * z,
        m[6] * x + m[7] * y + m[8] * z,
    )


def norm_name(name: str) -> str:
    return name.strip().replace("\\", "/").lower()


@dataclass
class LFile:
    path: str          # absolute path
    rel: str           # path relative to library root, e.g. "parts/s/3001s01.dat"
    title: str
    refs: list = field(default_factory=list)    # (colour, matrix, name)
    lines: list = field(default_factory=list)   # (colour, p1, p2)
    tris: list = field(default_factory=list)    # (colour, p1, p2, p3)
    moved_to: str | None = None


@dataclass
class Snap:
    gender: str              # "M" or "F"
    secs: list               # [(shape, radius, length)]
    caps: str
    center: bool
    origin: tuple            # world position of pos
    axis: tuple              # world direction of the snap's local +Y
    sid: str | None
    via: str                 # file that declared it

    @property
    def radius(self) -> float:
        return self.secs[0][1] if self.secs else 0.0

    @property
    def length(self) -> float:
        return sum(s[2] for s in self.secs)


class Library:
    def __init__(self, root: str, shadow_root: str | None = None):
        self.root = os.path.abspath(root)
        self.shadow_root = os.path.abspath(shadow_root) if shadow_root else None
        self._cache: dict[str, LFile | None] = {}
        self._dir_index: dict[str, dict[str, str]] = {}
        self._shadow_cache: dict[str, list] = {}

    # ---------------------------------------------------------------- lookup
    def _listing(self, base: str, d: str) -> dict[str, str]:
        key = os.path.join(base, d)
        if key not in self._dir_index:
            idx = {}
            if os.path.isdir(key):
                for f in os.listdir(key):
                    idx[f.lower()] = f
            self._dir_index[key] = idx
        return self._dir_index[key]

    def _find(self, base: str, rel: str) -> str | None:
        """Case-insensitive lookup of rel ("parts/s/x.dat") under base."""
        parts = rel.split("/")
        cur = base
        for p in parts:
            idx = self._listing(cur, "")
            real = idx.get(p.lower())
            if real is None:
                return None
            cur = os.path.join(cur, real)
        return cur if os.path.isfile(cur) else None

    def locate(self, name: str) -> tuple[str, str] | None:
        n = norm_name(name)
        for d in ("parts", "p"):
            rel = f"{d}/{n}"
            path = self._find(self.root, rel)
            if path:
                return path, rel
        return None

    # ---------------------------------------------------------------- parsing
    def load(self, name: str) -> LFile:
        n = norm_name(name)
        if n in self._cache:
            f = self._cache[n]
            if f is None:
                raise FileNotFoundError(name)
            return f
        loc = self.locate(n)
        if loc is None:
            self._cache[n] = None
            raise FileNotFoundError(f"LDraw file not found: {name} (root {self.root})")
        path, rel = loc
        f = LFile(path=path, rel=rel, title="")
        with open(path, encoding="utf-8", errors="replace") as fh:
            first = True
            for raw in fh:
                tok = raw.split()
                if not tok:
                    continue
                t = tok[0]
                if t == "0":
                    if first:
                        f.title = raw.strip()[1:].strip()
                        m = re.match(r"~Moved to\s+(\S+)", f.title)
                        if m:
                            f.moved_to = norm_name(m.group(1))
                            if not f.moved_to.endswith(".dat"):
                                f.moved_to += ".dat"
                        first = False
                    continue
                first = False
                if t == "1" and len(tok) >= 15:
                    c = int(tok[1])
                    v = [float(x) for x in tok[2:14]]
                    x, y, z, a, b, cc, d, e, ff, g, h, i = v
                    mat = (a, b, cc, d, e, ff, g, h, i, x, y, z)
                    f.refs.append((c, mat, norm_name(" ".join(tok[14:]))))
                elif t == "2" and len(tok) >= 8:
                    v = [float(x) for x in tok[2:8]]
                    f.lines.append((int(tok[1]), tuple(v[0:3]), tuple(v[3:6])))
                elif t == "3" and len(tok) >= 11:
                    v = [float(x) for x in tok[2:11]]
                    f.tris.append((int(tok[1]), tuple(v[0:3]), tuple(v[3:6]), tuple(v[6:9])))
                elif t == "4" and len(tok) >= 14:
                    v = [float(x) for x in tok[2:14]]
                    p1, p2, p3, p4 = tuple(v[0:3]), tuple(v[3:6]), tuple(v[6:9]), tuple(v[9:12])
                    c = int(tok[1])
                    f.tris.append((c, p1, p2, p3))
                    f.tris.append((c, p1, p3, p4))
                # type 5 (conditional lines) and anything else: dropped
        self._cache[n] = f
        return f

    def resolve_moved(self, name: str) -> str:
        """Follow '~Moved to' stubs; return the final file name."""
        n = norm_name(name)
        seen = set()
        while True:
            f = self.load(n)
            if not f.moved_to or n in seen:
                return n
            seen.add(n)
            n = f.moved_to

    def closure(self, names) -> set[str]:
        """Library-relative paths of every file reachable from names."""
        out: set[str] = set()
        stack = [norm_name(n) for n in names]
        seen = set()
        while stack:
            n = stack.pop()
            if n in seen:
                continue
            seen.add(n)
            f = self.load(n)
            out.add(f.rel)
            for _, _, ref in f.refs:
                stack.append(ref)
        return out

    # ---------------------------------------------------------------- flatten
    def flatten(self, name: str, is_stud=None):
        """Flatten a part.

        Returns dict with
          tris:  list of (colour, p1, p2, p3, tag)   colour 16 kept as 16 (= "part colour")
          lines: list of (colour, p1, p2, tag)
          prims: list of (name, matrix)              every sub-file reference with world matrix
        ``tag`` is the name of the outermost sub-file for which ``is_stud(name)`` is true
        (None otherwise), so stud geometry can be excluded from body measurements.
        """
        tris, lines, prims = [], [], []

        def rec(n, mat, colour, tag, depth):
            if depth > 64:
                raise RecursionError(n)
            f = self.load(n)
            det = (
                mat[0] * (mat[4] * mat[8] - mat[5] * mat[7])
                - mat[1] * (mat[3] * mat[8] - mat[5] * mat[6])
                + mat[2] * (mat[3] * mat[7] - mat[4] * mat[6])
            )
            del det  # BFC ignored: viewers render double sided
            for c, p1, p2, p3 in f.tris:
                cc = colour if c == 16 else c
                tris.append((cc, apply(mat, p1), apply(mat, p2), apply(mat, p3), tag))
            for c, p1, p2 in f.lines:
                cc = colour if c in (16, 24) else c
                lines.append((cc, apply(mat, p1), apply(mat, p2), tag))
            for c, m, ref in f.refs:
                wm = mat_mul(mat, m)
                prims.append((ref, wm, tag))
                cc = colour if c == 16 else c
                t = tag
                if t is None and is_stud is not None and is_stud(ref):
                    t = ref
                rec(ref, wm, cc, t, depth + 1)

        rec(norm_name(name), IDENTITY, 16, None, 0)
        return {"tris": tris, "lines": lines, "prims": prims}

    # ---------------------------------------------------------------- shadow
    def _shadow_lines(self, rel: str) -> list[str]:
        if not self.shadow_root:
            return []
        if rel in self._shadow_cache:
            return self._shadow_cache[rel]
        path = self._find(self.shadow_root, rel)
        out = []
        if path:
            with open(path, encoding="utf-8", errors="replace") as fh:
                for raw in fh:
                    s = raw.strip()
                    if s.startswith("0 !LDCAD "):
                        out.append(s[len("0 !LDCAD "):])
        self._shadow_cache[rel] = out
        return out

    def shadow_files(self, name: str) -> set[str]:
        """Shadow-library relative paths that carry data for the flattened part."""
        out = set()
        for rel in self.closure([name]):
            if self._shadow_lines(rel):
                out.add(rel)
        # SNAP_INCL may point at files outside the geometry closure
        extra = set()
        for rel in list(out):
            for s in self._shadow_lines(rel):
                if s.startswith("SNAP_INCL"):
                    ref = parse_meta(s).get("ref")
                    if ref:
                        loc = self.locate(ref)
                        if loc:
                            extra.add(loc[1])
        return out | {e for e in extra if self._shadow_lines(e)}

    def snaps(self, name: str) -> list[Snap]:
        """All SNAP_CYL entries of the flattened part, in part coordinates."""

        def rec(n, mat, depth) -> list[Snap]:
            f = self.load(n)
            meta = [parse_meta(s) | {"_kw": s.split()[0]} for s in self._shadow_lines(f.rel)]
            own: list[Snap] = []
            for m in meta:
                if m["_kw"] == "SNAP_CYL":
                    own.extend(expand_cyl(m, mat, f.rel))
                elif m["_kw"] == "SNAP_INCL" and m.get("ref"):
                    base = local_frame(m)
                    for off in grid_offsets(m):
                        lm = mat_mul(mat, mat_mul(base, translate(off)))
                        own.extend(rec(norm_name(m["ref"]), lm, depth + 1))
            clears = [m for m in meta if m["_kw"] == "SNAP_CLEAR"]
            child: list[Snap] = []
            for _, m, ref in f.refs:
                child.extend(rec(ref, mat_mul(mat, m), depth + 1))
            for c in clears:
                cid = c.get("id") or c.get("ID")
                if cid is None:
                    child = []
                else:
                    child = [s for s in child if (s.sid or "").lower() != cid.lower()]
            return own + child

        return rec(norm_name(name), IDENTITY, 0)


# -------------------------------------------------------------------- shadow meta helpers
def parse_meta(s: str) -> dict:
    out = {}
    for k, v in re.findall(r"\[(\w+)=([^\]]*)\]", s):
        out[k] = v.strip()
        out[k.lower()] = v.strip()
    return out


def translate(off) -> tuple:
    return (1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, off[0], off[1], off[2])


def local_frame(m: dict) -> tuple:
    pos = [float(x) for x in m.get("pos", "0 0 0").split()]
    ori = [float(x) for x in m.get("ori", "1 0 0 0 1 0 0 0 1").split()]
    return tuple(ori) + tuple(pos)


def grid_offsets(m: dict) -> list[tuple]:
    """Offsets (in the snap's local X/Z plane) from an LDCad [grid=...] value."""
    g = m.get("grid")
    if not g:
        return [(0.0, 0.0, 0.0)]
    tok = g.split()
    vals = []
    i = 0
    centred = []
    counts = []
    while len(counts) < 2:
        if tok[i].upper() == "C":
            centred.append(True)
            i += 1
        else:
            centred.append(False)
        counts.append(int(float(tok[i])))
        i += 1
    steps = [float(tok[i]), float(tok[i + 1])]
    axes = []
    for k in range(2):
        n, st = counts[k], steps[k]
        if centred[k]:
            start = -st * (n - 1) / 2.0
        else:
            start = 0.0
        axes.append([start + st * j for j in range(n)])
    for x in axes[0]:
        for z in axes[1]:
            vals.append((x, 0.0, z))
    return vals


def parse_secs(s: str) -> list:
    tok = s.split()
    out = []
    for i in range(0, len(tok) - 2, 3):
        out.append((tok[i], float(tok[i + 1]), float(tok[i + 2])))
    return out


def expand_cyl(m: dict, mat: tuple, via: str) -> list[Snap]:
    base = local_frame(m)
    out = []
    for off in grid_offsets(m):
        lm = mat_mul(mat, mat_mul(base, translate(off)))
        out.append(
            Snap(
                gender=m.get("gender", "M").upper(),
                secs=parse_secs(m.get("secs", "")),
                caps=m.get("caps", "one").lower(),
                center=m.get("center", "false").lower() == "true",
                origin=apply(lm, (0.0, 0.0, 0.0)),
                axis=apply_dir(lm, (0.0, 1.0, 0.0)),
                sid=m.get("id"),
                via=via,
            )
        )
    return out


def vlen(v) -> float:
    return math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
