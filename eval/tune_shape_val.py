"""Re-score the deterministic validation split and inspect uncertainty/rejection trade-offs."""
from __future__ import annotations

import argparse
import json
import random
from pathlib import Path

import numpy as np

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from api.shape import OTHER, ShapeClassifier, geom_vector, load_parts
from api.train import SEED, SampleWriter, embed_refs, embed_scene_rows, read_index, scan_scene_candidates, split_refs, split_scene_rows, threshold_metrics


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default='data/synth')
    ap.add_argument('--weights', default='weights/shape')
    ap.add_argument('--max-train-per-set', type=int, default=8000)
    ap.add_argument('--max-val-per-set', type=int, default=1600)
    args = ap.parse_args()
    root = Path('.')
    data = Path(args.data)
    parts = load_parts(root)
    rng = random.Random(SEED)
    ref_rows = read_index(data / 'refs' / 'index.jsonl')
    for row in ref_rows:
        if str(row.get('part', OTHER)) not in parts:
            row['part'] = OTHER
    _ref_train, ref_val = split_refs(ref_rows, rng)
    sc = ShapeClassifier(root, weights=args.weights)
    writer = SampleWriter(sc.embedder, batch_size=64)
    embed_refs(data, ref_val, writer, 'val')
    for setname in ('train-spread', 'train-crowded'):
        scanned = scan_scene_candidates(data, setname, parts)
        _tr, va = split_scene_rows(scanned, rng, args.max_train_per_set, args.max_val_per_set)
        embed_scene_rows(va, writer, 'val')
    rows = writer.finish()
    x = np.stack([r['embedding'] for r in rows]).astype(np.float32)
    g = np.stack([geom_vector(r['geom']) for r in rows]).astype(np.float32)
    probs, labels = sc.predict_arrays(x, g)
    y = np.array([r['label'] for r in rows], dtype=object)
    subsets = np.array([r.get('subset', 'refs') for r in rows], dtype=object)
    print('rows', len(rows), 'labels', len(labels), flush=True)
    np.savez_compressed('.tmp/shape_val_probs.npz', probs=probs, labels=np.array(labels, dtype=object), y=y, subsets=subsets)
    results = []
    for reject in (0.10, 0.16, 0.22, 0.30, 0.40, 0.50):
        for probu in (0.30, 0.40, 0.50, 0.60, 0.72, 0.82, 0.84, 0.86, 0.88, 0.90):
            for marginu in (0.04, 0.08, 0.12, 0.18, 0.26, 0.34):
                m = threshold_metrics(probs, labels, y, subsets, reject, probu, marginu)
                sp = m.get('train-spread_precision', 0)
                cr = m.get('train-crowded_precision', 0)
                results.append({
                    'reject': reject, 'probu': probu, 'marginu': marginu,
                    'precision': m['confident_precision'], 'recall': m['confident_recall'],
                    'spread_precision': sp, 'crowded_precision': cr,
                    'confident': m['confident'], 'uncertain': m['uncertain'], 'other': m['other'],
                    'meets': sp >= .9 and cr >= .85,
                })
    meets = [r for r in results if r['meets']]
    if meets:
        best = max(meets, key=lambda r: (r['recall'], r['precision']))
    else:
        best = max(results, key=lambda r: ((r['spread_precision'] + r['crowded_precision']) / 2, r['precision'], r['recall']))
    print('BEST', json.dumps(best, indent=2))
    print('TOP_PRECISION_RECALL')
    for r in sorted(results, key=lambda z: (z['precision'], z['recall']), reverse=True)[:15]:
        print(json.dumps(r))
    print('HIGH_PRECISION')
    for r in sorted([z for z in results if z['precision'] >= .9], key=lambda z: z['recall'], reverse=True)[:10]:
        print(json.dumps(r))

if __name__ == '__main__':
    main()
