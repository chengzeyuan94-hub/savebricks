#!/usr/bin/env bash
# PROGRESS v9 single-process timing (same method as scripts/speed_v2.sh): one fresh process per run,
# warm-up + 1 timed pass, no other GPU job. Compares weights/shape with weights/recog-v3 at 2048 px.
set -eu
cd "$(dirname "$0")/.."
source env.sh
unset SEG_CACHE RAW_MASK_CACHE
PY=.venv/bin/python
OUT=evidence/recog-v3/speed.jsonl
mkdir -p evidence/recog-v3
IMAGES=(
  photos/real/01_spread_on_towel.jpg
  photos/real/02_dense_heap_closeup.jpg
  photos/real/03_bin_with_baseplates.jpg
  data/synth-bl/test-spread/img/000005.jpg
  data/synth-bl/test-crowded/img/000000.jpg
  data/real-public/tagged/photos/1/0_022X_original_1608916900045.jpg
)
for img in "${IMAGES[@]}"; do
  $PY eval/speed_v2.py "$img" --max-side 2048 --weights weights/shape --out "$OUT"
  $PY eval/speed_v2.py "$img" --max-side 2048 --weights weights/recog-v3 --out "$OUT"
done
