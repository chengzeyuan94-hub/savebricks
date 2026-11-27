"""Measure raw instance-segmentation detection metrics on synthetic scenes."""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
from PIL import Image

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from api.segment import BrickSegmenter
from api.shape import load_parts
from eval.run_eval import build_gt, load_scene, match_detections


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default='data/synth')
    ap.add_argument('--set', default='train-spread')
    ap.add_argument('--limit', type=int, default=3)
    args = ap.parse_args()
    parts = load_parts('.')
    rows = load_scene(Path(args.data) / args.set, parts, args.set)[:args.limit]
    seg = BrickSegmenter()
    out = []
    tot_t = tot_m = tot_d = 0
    for scene in rows:
        im = Image.open(scene['img']).convert('RGB')
        t0 = time.perf_counter()
        r = seg.segment(im)
        gt_labels, gt_infos = build_gt(scene, parts)
        matches, ious = match_detections(r.detections, gt_labels, gt_infos)
        targets = {g['index'] for g in gt_infos if g['target']}
        matched_targets = {gi for gi in matches.values() if gi in targets}
        row = {
            'image': scene['stem'], 'targets': len(targets), 'detections': len(r.detections),
            'matched_targets': len(matched_targets), 'recall': len(matched_targets)/max(1,len(targets)),
            'seconds': time.perf_counter()-t0,
            'missed_parts': sorted(str(gt_infos[gi]['part']) for gi in targets-set(matched_targets)),
            'mean_iou': float(np.mean(list(ious.values()))) if ious else 0,
        }
        tot_t += len(targets); tot_m += len(matched_targets); tot_d += len(r.detections)
        out.append(row)
        print(json.dumps(row), flush=True)
    print(json.dumps({'images':len(out),'targets':tot_t,'detections':tot_d,'matched_targets':tot_m,'recall':tot_m/max(1,tot_t)}, indent=2))

if __name__ == '__main__':
    main()
