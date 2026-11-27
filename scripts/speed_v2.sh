#!/usr/bin/env bash
# M4 single-process timing: same image at --max-side 1024 and 2048, one fresh process per run
# (warm-up + 1 timed pass inside eval/speed_v2.py). Output: evidence/speed-v2/speed.jsonl
set -u
cd "$(dirname "$0")/.."
source env.sh
PY=.venv/bin/python
OUT=evidence/speed-v2/speed.jsonl
mkdir -p evidence/speed-v2
IMAGES=(
  photos/real/01_spread_on_towel.jpg
  photos/real/02_dense_heap_closeup.jpg
  photos/real/03_bin_with_baseplates.jpg
  data/synth-bl/test-spread/img/000005.jpg
  data/synth-bl/test-crowded/img/000000.jpg
  data/real-public/tagged/photos/1/0_022X_original_1608916900045.jpg
)
for img in "${IMAGES[@]}"; do
  $PY eval/speed_v2.py "$img" --max-side 1024 --weights weights/shape-baseline --out "$OUT"
  $PY eval/speed_v2.py "$img" --max-side 2048 --weights weights/shape --out "$OUT"
done
