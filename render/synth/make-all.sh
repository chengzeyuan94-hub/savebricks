#!/usr/bin/env bash
# Regenerate every synthetic data set under data/synth/ (gitignored) + evidence/synth/.
#   render/synth/make-all.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
source env.sh

# distractor parts: LDraw files (only if the official library is available) + mesh pack
if [ -d "${LDRAW_SRC:-/nonexistent}" ]; then
  python3 tools/ldraw/copy_subset.py --add render/synth/distractors.txt
fi
python3 tools/ldraw/build_catalog.py --distractors render/synth/distractors.txt --out render/synth/distractors

rm -f data/synth/READY-*
npx tsx render/synth/generate.ts --set refs          --per-part 192 --per-other 48 --seed 1
npx tsx render/synth/generate.ts --set train-spread  --count 600 --seed 1000   --verify 5
npx tsx render/synth/generate.ts --set train-crowded --count 600 --seed 200000 --verify 5
npx tsx render/synth/generate.ts --set test-spread   --count 60  --seed 900000 --verify 5
npx tsx render/synth/generate.ts --set test-crowded  --count 50  --seed 950000 --verify 5
.venv/bin/python render/synth/sheets.py
du -sh data/synth
