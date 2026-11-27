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
# segmentation cache shared by configurations that send identical pixels (see eval/run_eval.py)
export SEG_CACHE=.tmp/seg-cache
case "$job" in
  bl-proto) $PY $E --data data/synth-bl --weights weights/shape-baseline --max-side 1024 $C --tag bl-proto "$@" ;;
  bl-new)   $PY $E --data data/synth-bl --weights weights/shape --max-side 2048 $C --tag bl-new "$@" ;;
  tj-proto) $PY $E --data data/synth --weights weights/shape-baseline --max-side 1024 $C --tag tj-proto "$@" ;;
  tj-new)   $PY $E --data data/synth --weights weights/shape --max-side 2048 $C --tag tj-new "$@" ;;
  gd-single-proto) $PY eval/real_public_eval.py single --weights weights/shape-baseline --max-side 1024 --tag proto "$@" ;;
  gd-single-new)   $PY eval/real_public_eval.py single --weights weights/shape --max-side 2048 --tag new "$@" ;;
  gd-tagged-proto) $PY eval/real_public_eval.py tagged --weights weights/shape-baseline --max-side 1024 --count 300 --tag proto2 "$@" ;;
  gd-tagged-new)   $PY eval/real_public_eval.py tagged --weights weights/shape --max-side 2048 --count 300 --tag new2 "$@" ;;
  real-proto) $PY eval/annotate_real_v2.py --weights weights/shape-baseline --max-side 1024 --tag proto "$@" ;;
  real-new)   $PY eval/annotate_real_v2.py --weights weights/shape --max-side 2048 --tag new "$@" ;;
  train-23)   $PY -m api.train --classes catalog/classes-23.json --data-root data/synth --extra-data-roots data/synth-bl \
                --real-public-other 3000 --max-other-refs 2500 --out weights/shape --no-export "$@" ;;
  tune-pipe) $PY eval/tune_pipeline_val.py --weights weights/shape --per-set 10 --out weights/shape-pipethr "$@" ;;
  bl-pipe) $PY $E --data data/synth-bl --weights weights/shape-pipethr --max-side 2048 $C --tag bl-pipe "$@" ;;
  tj-pipe) $PY $E --data data/synth --weights weights/shape-pipethr --max-side 2048 $C --tag tj-pipe "$@" ;;
  gd-single-pipe) $PY eval/real_public_eval.py single --weights weights/shape-pipethr --max-side 2048 --tag pipe "$@" ;;
  real-pipe) $PY eval/annotate_real_v2.py --weights weights/shape-pipethr --max-side 2048 --tag pipe "$@" ;;
  gd-tagged-pipe) $PY eval/real_public_eval.py tagged --weights weights/shape-pipethr --max-side 2048 --count 300 --tag pipe "$@" ;;
  py) $PY "$@" ;;  # any repo python script
esac
