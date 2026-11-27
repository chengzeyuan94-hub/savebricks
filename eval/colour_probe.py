"""Probe colour recognition against synthetic scene ground truth (train data only)."""
from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from api.colour import ColourMatcher, interior_pixels, srgb_to_lab, white_balance_gains
from eval.run_eval import id_map_array


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default='data/synth')
    ap.add_argument('--sets', nargs='+', default=['train-spread', 'train-crowded'])
    ap.add_argument('--limit', type=int, default=0)
    args = ap.parse_args()
    matcher = ColourMatcher('.')
    total = correct = 0
    conf = Counter()
    per_true = defaultdict(lambda: [0, 0])
    dists = []
    for setname in args.sets:
        metas = sorted((Path(args.data) / setname / 'meta').glob('*.json'))
        if args.limit:
            metas = metas[:args.limit]
        for mp in metas:
            stem = mp.stem
            imgp = Path(args.data) / setname / 'img' / f'{stem}.jpg'
            instp = Path(args.data) / setname / 'inst' / f'{stem}.png'
            if not imgp.exists() or not instp.exists():
                continue
            meta = json.loads(mp.read_text())
            image = Image.open(imgp).convert('RGB')
            arr = np.asarray(image)
            idmap = id_map_array(instp)
            union = idmap > 0
            gains = white_balance_gains(arr, union)
            for inst in meta.get('instances', []):
                if str(inst.get('part','')).startswith('other') or float(inst.get('visible_frac',0)) < 0.6:
                    continue
                mask = idmap == int(inst['id'])
                if not mask.any():
                    continue
                pix = interior_pixels(arr, mask, inst.get('bbox'))
                if not len(pix):
                    continue
                med = np.median(pix.astype(np.float64), axis=0)
                lab = srgb_to_lab(np.asarray(np.clip(med * gains, 0, 255)))
                pred, cands, close, ds = matcher.match_lab(lab)
                true = int(inst['colour'])
                total += 1
                correct += int(pred == true)
                per_true[true][0] += int(pred == true)
                per_true[true][1] += 1
                if pred != true:
                    conf[(true, pred)] += 1
                dists.append(ds[0])
    print(json.dumps({
        'total': total,
        'accuracy': correct / max(1, total),
        'mean_best_deltae': float(np.mean(dists)) if dists else 0,
        'confusions': [{'true': a, 'predicted': b, 'count': c} for (a,b),c in conf.most_common(20)],
        'per_true': {str(k): {'correct': v[0], 'total': v[1], 'acc': v[0]/max(1,v[1])} for k,v in sorted(per_true.items())},
    }, indent=2))

if __name__ == '__main__':
    main()
