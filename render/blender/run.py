"""Batch driver for the Blender synthetic sets (project .venv; launches Blender workers).

    .venv/bin/python render/blender/run.py --set train-spread --count 600 [--workers 2] [--start 0]

Splits the index range into chunks, runs `--workers` Blender processes in parallel (each renders
a chunk, retrying crashed images once), post-processes finished renders in a process pool, writes
set.json and READY-<set> when every image of the set exists. Resumable: finished images are skipped.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import threading
import time
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
from split_bl import SET_SEEDS, SPLITS  # noqa: E402

BLENDER = os.environ.get("BLENDER", str(Path.home() / "Applications/Blender-5.2.1.app/Contents/MacOS/Blender"))


def blender_env() -> dict:
    env = dict(os.environ)
    tmp = ROOT / ".tmp" / "blender-tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    env["TMPDIR"] = str(tmp)
    env["BLENDER_USER_RESOURCES"] = str(ROOT / ".cache" / "blender")
    return env


def run_blender(setname: str, indices: list[int], out: Path, samples: int, log: Path) -> int:
    cmd = [BLENDER, "--background", "--factory-startup", "--python", str(HERE / "gen_blender.py"), "--",
           "--set", setname, "--indices", ",".join(map(str, indices)), "--out", str(out), "--samples", str(samples)]
    with log.open("a") as f:
        f.write(f"\n# {datetime.now().isoformat()} {' '.join(cmd)}\n")
        f.flush()
        p = subprocess.run(cmd, stdout=f, stderr=subprocess.STDOUT, env=blender_env())
    return p.returncode


def post_one(args: tuple[str, str, int]) -> dict:
    from post import process
    data, setname, n = args
    return process(Path(data) / setname, n)


def write_set_json(setdir: Path, setname: str, count: int) -> None:
    split = "test" if setname.startswith("test") else "train"
    manifest = json.loads((HERE / "assets" / "MANIFEST.json").read_text())
    info = {
        "set": setname, "kind": "photos", "split": split, "subset": setname.split("-")[1], "count": count,
        "seed_base": SET_SEEDS[setname], "seed_rule": "image n uses seed = seed_base + n",
        "split_definition": {
            "note": "train-* draw only from the 'train' definition, test-* only from 'test'. Ground materials, HDRIs, "
                    "lamp colour-temperature bands, light-level bands, auto-exposure targets and seed ranges are disjoint "
                    "(render/blender/split_bl.py, render/blender/assets/MANIFEST.json).",
            "materials": sorted(k for k, v in manifest["materials"].items() if v["split"] == split),
            "hdris": sorted(k for k, v in manifest["hdris"].items() if v["split"] == split),
        } | SPLITS[split],
        "format": "img/<n:06d>.jpg, inst/<n:06d>.png (RGB id = R + 256G + 65536B, 0 = background), meta/<n:06d>.json, scene/<n:06d>.json (Blender scene record)",
        "generator": "render/blender/gen_blender.py (Blender 5.2.1, Cycles Metal + OIDN, Bullet rigid-body drop) + render/blender/post.py (phone pipeline, projected full_px)",
        "created": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    (setdir / "set.json").write_text(json.dumps(info, indent=1), encoding="utf-8")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--set", required=True, choices=list(SET_SEEDS))
    ap.add_argument("--count", type=int, required=True)
    ap.add_argument("--start", type=int, default=0)
    ap.add_argument("--workers", type=int, default=2)
    ap.add_argument("--chunk", type=int, default=8)
    ap.add_argument("--samples", type=int, default=64)
    ap.add_argument("--data", default=str(ROOT / "data" / "synth-bl"))
    ap.add_argument("--no-ready", action="store_true")
    args = ap.parse_args()
    out = Path(args.data)
    setdir = out / args.set
    setdir.mkdir(parents=True, exist_ok=True)
    log = setdir / "blender.log"
    todo = [n for n in range(args.start, args.start + args.count) if not (setdir / "meta" / f"{n:06d}.json").exists()]
    chunks = [todo[i : i + args.chunk] for i in range(0, len(todo), args.chunk)]
    print(f"[run] {args.set}: {len(todo)} to render in {len(chunks)} chunks, {args.workers} Blender workers", flush=True)
    t0 = time.perf_counter()
    lock = threading.Lock()
    posted: set[int] = set()
    pool = ProcessPoolExecutor(max_workers=3)
    futures = []

    def submit_ready() -> None:
        with lock:
            for n in todo:
                if n in posted:
                    continue
                if (setdir / "raw" / f"{n:06d}" / "DONE").exists():
                    posted.add(n)
                    futures.append(pool.submit(post_one, (str(out), args.set, n)))

    def worker() -> None:
        while True:
            with lock:
                if not chunks:
                    return
                ch = chunks.pop(0)
            for attempt in range(2):
                left = [n for n in ch if not (setdir / "raw" / f"{n:06d}" / "DONE").exists() and not (setdir / "meta" / f"{n:06d}.json").exists()]
                if not left:
                    break
                rc = run_blender(args.set, left, out, args.samples, log)
                if rc != 0:
                    print(f"[run] blender exit {rc} on chunk {left[0]}.. (attempt {attempt + 1})", flush=True)
            submit_ready()

    threads = [threading.Thread(target=worker) for _ in range(args.workers)]
    for t in threads:
        t.start()
    done_prev = -1
    while any(t.is_alive() for t in threads):
        time.sleep(10)
        submit_ready()
        done = sum(1 for f in futures if f.done())
        if done != done_prev and done % 10 == 0:
            el = time.perf_counter() - t0
            print(f"[run] {args.set}: {done}/{len(todo)} posted, {el / 60:.1f} min, {el / max(done, 1):.1f} s/img", flush=True)
            done_prev = done
    submit_ready()
    stats = []
    errors = 0
    for f in futures:
        try:
            stats.append(f.result())
        except Exception as exc:  # noqa: BLE001
            errors += 1
            print(f"[run] post error: {exc}", flush=True)
    pool.shutdown()
    el = time.perf_counter() - t0
    have = sorted(int(p.stem) for p in (setdir / "meta").glob("*.json")) if (setdir / "meta").exists() else []
    missing = [n for n in range(args.start, args.start + args.count) if n not in set(have)]
    rec = {"set": args.set, "time": datetime.now().isoformat(timespec="seconds"), "rendered": len(stats), "post_errors": errors,
           "wall_s": round(el, 1), "s_per_image": round(el / max(1, len(stats)), 2), "workers": args.workers, "samples": args.samples,
           "missing": missing[:50]}
    with (out / "throughput.jsonl").open("a") as f:
        f.write(json.dumps(rec) + "\n")
    print(f"[run] {json.dumps(rec)}", flush=True)
    total = len(have)
    write_set_json(setdir, args.set, total)
    if not missing and not args.no_ready:
        (out / f"READY-{args.set}").write_text(datetime.now().isoformat())


if __name__ == "__main__":
    main()
