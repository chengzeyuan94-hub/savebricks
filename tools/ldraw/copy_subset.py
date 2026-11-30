"""Copy the part of the official LDraw library (and of the LDCad Shadow library) that the
catalogue needs into the repository.

    python3 tools/ldraw/copy_subset.py            # sources from $LDRAW_SRC / $SHADOW_SRC

Writes
  ldraw/parts/..., ldraw/parts/s/..., ldraw/p/... : transitive closure of the catalogue parts
  ldraw/LDConfig.ldr, CAreadme.txt, CAlicense*.txt, Readme.txt : library licence/readme files
  ldraw/shadow/{parts,p}/... + LICENSE.md   : LDCad Shadow meta data for the same files
  ldraw/SUBSET.txt                          : list of copied files
File names are written in lower case.

    python3 tools/ldraw/copy_subset.py --add render/synth/distractors.txt

Add mode (used for the synthetic-data distractor parts): copies the closure of the files listed
(second column of each non-comment line) into ldraw/ without removing anything, and appends the
newly copied files to ldraw/SUBSET.txt. Re-run it after a full copy (which rebuilds ldraw/).
"""

from __future__ import annotations

import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from catalog_def import PARTS  # noqa: E402
from ldraw import Library  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(HERE))
DEST = os.path.join(ROOT, "ldraw")
LIB_EXTRA = ["LDConfig.ldr", "CAreadme.txt", "CAlicense.txt", "CAlicense4.txt", "Readme.txt"]


def read_list(path: str) -> list[str]:
    """Second column (LDraw file) of every non-comment line of a distractor list."""
    out = []
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            tok = line.split("#", 1)[0].split()
            if len(tok) >= 2:
                out.append(tok[1])
    return out


def add_files(lib: Library, list_path: str) -> int:
    names = [lib.resolve_moved(n) for n in read_list(list_path)]
    rels = sorted(lib.closure(names))
    sub = os.path.join(DEST, "SUBSET.txt")
    with open(sub, encoding="utf-8") as fh:
        listed = {ln.strip() for ln in fh}
    new = []
    for rel in rels:
        out = os.path.join(DEST, rel.lower())
        if rel.lower() in listed and os.path.isfile(out):
            continue
        loc = lib._find(lib.root, rel)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        if not os.path.isfile(out):
            shutil.copyfile(loc, out)
        if rel.lower() not in listed:
            new.append(rel.lower())
    if new:
        with open(sub, "a", encoding="utf-8") as fh:
            fh.write(f"\n# added by copy_subset.py --add {os.path.relpath(list_path, ROOT)} (synthetic-data distractor parts)\n")
            for rel in new:
                fh.write(rel + "\n")
    print(f"{len(names)} listed parts, closure {len(rels)} files, {len(new)} newly added to {DEST}")
    return 0


def merge_catalog(lib: Library, shadow: str | None) -> int:
    """Additively copy any missing catalogue & shadow files into ldraw/ without wiping existing files."""
    names = [lib.resolve_moved(stem + ".dat") for _, stem, *_ in PARTS]
    shadow_rels: set[str] = set()
    for n in names:
        shadow_rels |= lib.shadow_files(n)
    # Shadow SNAP_INCL may reference LDraw files outside the geometry closure (e.g. 3942c -> 3942a).
    extra_names = [r[len("parts/"):] for r in shadow_rels if r.startswith("parts/")]
    rels = sorted(lib.closure(names + extra_names))
    sub = os.path.join(DEST, "SUBSET.txt")
    with open(sub, encoding="utf-8") as fh:
        listed = {ln.strip() for ln in fh}
    added: list[str] = []
    for rel in rels:
        key = rel.lower()
        out = os.path.join(DEST, key)
        if not os.path.isfile(out):
            loc = lib._find(lib.root, rel)
            os.makedirs(os.path.dirname(out), exist_ok=True)
            shutil.copyfile(loc, out)
        if key not in listed:
            added.append(key)
    if shadow:
        for rel in sorted(shadow_rels):
            key = "shadow/" + rel.lower()
            out = os.path.join(DEST, key)
            if not os.path.isfile(out):
                loc = lib._find(lib.shadow_root, rel)
                os.makedirs(os.path.dirname(out), exist_ok=True)
                shutil.copyfile(loc, out)
            if key not in listed:
                added.append(key)
    if added:
        with open(sub, "a", encoding="utf-8") as fh:
            fh.write("\n# added by copy_subset.py --merge (catalogue expansion)\n")
            for rel in added:
                fh.write(rel + "\n")
    print(f"merged {len(PARTS)} catalogue parts: {len(added)} newly added files in {DEST}")
    return 0


def main() -> int:
    src = os.environ.get("LDRAW_SRC")
    shadow = os.environ.get("SHADOW_SRC")
    if not src or not os.path.isdir(src):
        print("set LDRAW_SRC to the official LDraw library (source env.sh)", file=sys.stderr)
        return 2
    lib = Library(src, shadow)
    if len(sys.argv) >= 2 and sys.argv[1] == "--merge":
        return merge_catalog(lib, shadow)
    if len(sys.argv) >= 3 and sys.argv[1] == "--add":
        return add_files(lib, os.path.abspath(sys.argv[2]))
    names = []
    for pid, stem, *_ in PARTS:
        names.append(lib.resolve_moved(stem + ".dat"))
    shadow_rels = set()
    for n in names:
        shadow_rels |= lib.shadow_files(n)
    extra_names = [r[len("parts/"):] for r in shadow_rels if r.startswith("parts/")]
    rels = sorted(lib.closure(names + extra_names))

    if os.path.isdir(DEST):
        shutil.rmtree(DEST)
    os.makedirs(DEST)
    copied = []
    for rel in rels:
        loc = lib._find(lib.root, rel)
        out = os.path.join(DEST, rel.lower())
        os.makedirs(os.path.dirname(out), exist_ok=True)
        shutil.copyfile(loc, out)
        copied.append(rel.lower())
    for f in LIB_EXTRA:
        p = os.path.join(src, f)
        if os.path.isfile(p):
            shutil.copyfile(p, os.path.join(DEST, f))
            copied.append(f)
    sh_copied = []
    if shadow:
        for rel in sorted(shadow_rels):
            loc = lib._find(lib.shadow_root, rel)
            out = os.path.join(DEST, "shadow", rel.lower())
            os.makedirs(os.path.dirname(out), exist_ok=True)
            shutil.copyfile(loc, out)
            sh_copied.append("shadow/" + rel.lower())
        lic = os.path.join(shadow, "LICENSE.md")
        if os.path.isfile(lic):
            shutil.copyfile(lic, os.path.join(DEST, "shadow", "LICENSE.md"))
            sh_copied.append("shadow/LICENSE.md")
    with open(os.path.join(DEST, "SUBSET.txt"), "w", encoding="utf-8") as fh:
        fh.write("Subset of the LDraw.org parts library (CC BY 4.0, see CAreadme.txt / CAlicense4.txt)\n")
        fh.write("copied by tools/ldraw/copy_subset.py: only the files the 拼啥 catalogue needs.\n")
        fh.write("shadow/: LDCad Shadow library meta data by Roland Melkert et al. (CC BY-SA 4.0, see shadow/LICENSE.md)\n\n")
        for c in copied + sh_copied:
            fh.write(c + "\n")
    size = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(DEST) for f in fs)
    print(f"copied {len(rels)} library files + {len(copied) - len(rels)} licence/config files, "
          f"{len(sh_copied)} shadow files into {DEST} ({size / 1024:.0f} KiB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
