#!/bin/bash
# Full Blender synthetic dataset (test sets first). Resumable.
# Usage: render/blender/make-all.sh [train_count] [workers]
set -e
cd "$(dirname "$0")/../.."
source env.sh
N=${1:-600}; W=${2:-3}
PY=.venv/bin/python
[ -f render/blender/assets/MANIFEST.json ] || $PY render/blender/fetch_assets.py
$PY render/blender/run.py --set test-spread --count 60 --workers $W
$PY render/blender/run.py --set test-crowded --count 50 --workers $W
$PY render/blender/run.py --set train-spread --count $N --workers $W
$PY render/blender/run.py --set train-crowded --count $N --workers $W
