#!/bin/bash
# Recogniser v2 measurement jobs (docs/GOAL_overnight_recogniser.md, M6).
# Usage: scripts/v2_jobs.sh <job> ; logs go to .tmp/<job>.log, JSON to eval/results/.
#   proto = 1024 px upload + weights/shape-baseline ; new = 2048 px upload + weights/shape
set -e
cd "$(dirname "$0")/.."
source env.sh
PY=.venv/bin/python
C="--classes catalog/classes-23.json"
E=eval/run_eval.py
job=$1; shift || true
case "$job" in
  bl-proto) $PY $E --data data/synth-bl --weights weights/shape-baseline --max-side 1024 $C --tag bl-proto "$@" ;;
  bl-new)   $PY $E --data data/synth-bl --weights weights/shape --max-side 2048 $C --tag bl-new "$@" ;;
  tj-proto) $PY $E --data data/synth --weights weights/shape-baseline --max-side 1024 $C --tag tj-proto "$@" ;;
  tj-new)   $PY $E --data data/synth --weights weights/shape --max-side 2048 $C --tag tj-new "$@" ;;
  gd-single-proto) $PY eval/real_public_eval.py single --weights weights/shape-baseline --max-side 1024 --tag proto "$@" ;;
  gd-single-new)   $PY eval/real_public_eval.py single --weights weights/shape --max-side 2048 --tag new "$@" ;;
  gd-tagged-proto) $PY eval/real_public_eval.py tagged --weights weights/shape-baseline --max-side 1024 --count 300 --tag proto "$@" ;;
  gd-tagged-new)   $PY eval/real_public_eval.py tagged --weights weights/shape --max-side 2048 --count 300 --tag new "$@" ;;
  py) $PY "$@" ;;  # any repo python script
esac
