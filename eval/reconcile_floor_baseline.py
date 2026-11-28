"""Reconcile a *reported* baseline tally against its archived public polygons.

This audit never imports the recognition pipeline or reads any candidate predictions.
Numerical fits describe ambiguity in the old measurement, not background labels.
"""
from __future__ import annotations

import argparse
import itertools
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw


CENTRE = np.array([183, 160, 139])
TARGET_PERCENT = dict(d155=63, d233=61, d117=78)
MIN_HALF = 15
MAX_HALF = 90


def pixels_by_detection(image, detections, raster):
    rows = []
    for d in detections:
        polygon = np.asarray(d["polygon"], dtype=np.int32)
        x, y, w, h = cv2.boundingRect(polygon)
        polygon = polygon - [x, y]
        if raster == "opencv":
            mask = np.zeros((h,w), dtype=np.uint8)
            cv2.fillPoly(mask, [polygon.astype(np.int32)], 1)
        elif raster == "pillow":
            tile = Image.new("1", (w,h))
            ImageDraw.Draw(tile).polygon(list(map(tuple,polygon.tolist())), fill=1)
            mask = np.asarray(tile)
        else:
            yy, xx = np.mgrid[:h,:w] + .5
            mask = np.zeros((h,w), dtype=bool)
            for (x0,y0), (x1,y1) in zip(polygon, np.roll(polygon,1,axis=0)):
                if y0 != y1:
                    between = (yy > min(y0,y1)) & (yy <= max(y0,y1))
                    mask ^= between & (xx < x0+(yy-y0)*(x1-x0)/(y1-y0))
        vals = image[y:y+h,x:x+w][mask.astype(bool)]
        if not len(vals):
            raise ValueError("Empty raster for " + d["id"])
        rows.append(vals)
    return rows


def cumulative_box_counts(pixels, shift):
    # Index t means that an 8-bit channel satisfies C-t <= channel <= C+t+shift.
    # shift -1/0/1 covers the integer endpoints around a rounded channel mean.
    delta = pixels.astype(np.int16) - CENTRE
    bins = np.minimum(np.maximum(-delta, delta-shift), MAX_HALF+1)
    shape = (MAX_HALF+2,) * 3
    index = np.ravel_multi_index(bins.T, shape)
    counts = np.bincount(index, minlength=np.prod(shape)).reshape(shape)
    for axis in range(3):
        counts = counts.cumsum(axis, dtype=np.uint32)
    return counts


def predicates(detections):
    batch = []
    for row in detections:
        first = (row["candidates"] or [{}])[0]
        score = first.get("score", 0)
        batch.append(row["uncertain"] and first.get("part") not in (None, "other")
                     and np.isfinite(score) and score >= .05)
    batch = np.asarray(batch)
    named = np.asarray([row["part"] != "other" for row in detections])
    return batch, named, np.asarray([row["colour"] == 19 for row in detections])


def collect_axis_fits(rows, raster, ids, batch, named, tan, sets):
    lens = np.array([len(r) for r in rows])
    starts = np.cumsum(np.r_[0,lens[:-1]])
    rgb = np.concatenate(rows).reshape(-1,1,3)
    counters = {"match_three_percentages":0, "match_ui_definition":0, "match_named_definition":0}
    for shift in itertools.product([-1,0,1], repeat=3):
        shift = np.asarray(shift)
        feasible = np.ones((MAX_HALF+2,)*3, bool)
        for det_id, percent in TARGET_PERCENT.items():
            i = ids.index(det_id)
            counts = cumulative_box_counts(rows[i], shift).astype(np.int64)
            # Round-to-nearest percentage, lower endpoint inclusive; integer comparisons.
            feasible &= (counts*200 >= (2*percent-1)*lens[i]) & (counts*200 < (2*percent+1)*lens[i])
        params = np.array(np.nonzero(feasible)).T
        params = params[(params.min(axis=1)>=MIN_HALF) & (params.max(axis=1)<=MAX_HALF)]
        counters["match_three_percentages"] += len(params)
        for half in params:
            lo, hi = (CENTRE-half).astype(np.uint8), (CENTRE+half+shift).astype(np.uint8)
            inside = cv2.inRange(rgb, lo, hi).ravel() // 255
            counts = np.add.reduceat(inside,starts,dtype=int)
            floor = counts*2 > lens
            if floor.sum()!=25 or (counts*5>4*lens).sum()!=6 or (floor & tan).sum()!=16:
                continue
            ui_n = int((floor & batch).sum())
            named_n = int((floor & named & batch).sum())
            counters["match_ui_definition"] += int(ui_n == 16)
            counters["match_named_definition"] += int(named_n == 16)
            if named_n != 16 and ui_n != 16:
                continue
            key = tuple(ids[i] for i in np.flatnonzero(floor))
            common = sets.setdefault(key, dict(floor_ids=list(key), ui_batch_count=ui_n,
                ui_batch_ids=[ids[i] for i in np.flatnonzero(floor & batch)], named_batch_count=named_n,
                named_batch_ids=[ids[i] for i in np.flatnonzero(floor & batch & named)], fits=[]))
            common["fits"].append({"raster":raster, "lo":lo.tolist(), "hi":hi.tolist()})
    return counters


def background_samples(image, detections):
    h,w,_ = image.shape
    yy,xx = np.mgrid[:h,:w]
    union = np.zeros((h,w), np.uint8)
    for d in detections:
        cv2.fillPoly(union,[np.asarray(d["polygon"],np.int32)],1)
    for side in [12,24,48,80,120,160,220]:
        xs,ys = np.minimum(xx,w-1-xx)<side, np.minimum(yy,h-1-yy)<side
        masks = {"four_corners":xs&ys, "bottom_corners":xs&(yy>=h-side),
                 "bottom":yy>=h-side, "edges":xs|ys}
        if side == 12:
            masks["all_gaps"] = np.ones_like(xs)
        for name,mask in masks.items():
            px = image[mask & (union==0)].astype(float)
            for trim in [0,.02,.05,.10]:
                bounds = np.quantile(px, [trim,1-trim], axis=0)
                cropped = px[np.all((px>=bounds[0]) & (px<=bounds[1]),axis=1)]
                yield name,side,trim,cropped.mean(0),np.cov(cropped,rowvar=False)


def radial_audit(rows, ids, batch, named, tan, samples):
    # Inverse intervals permit *every* common radius, not just exactly two sigmas.
    all_pixels = np.concatenate(rows).astype(float)
    lens = [len(r) for r in rows]
    starts = np.cumsum(np.r_[0,lens[:-1]])
    example = np.concatenate([rows[ids.index(i)] for i in TARGET_PERCENT]).astype(float)
    lengths = np.asarray([lens[ids.index(i)] for i in TARGET_PERCENT])
    offsets = np.cumsum(np.r_[0,lengths[:-1]])
    audit = dict(variants=0, possible_common_radius_for_examples=0, match_ui_definition=0, match_named_definition=0)
    sets = {}
    for sample,side,trim,empirical,cov in samples:
        centres = [CENTRE, CENTRE+.49, CENTRE-.49]
        if np.max(np.abs(empirical-CENTRE))<=4:
            centres.append(empirical)
        sigma = np.sqrt(np.diag(cov))
        precision = np.linalg.inv(cov + np.eye(3)*.0001)
        for centre in centres:
            distances = [lambda d: np.linalg.norm(d,axis=1), lambda d: np.max(np.abs(d)/sigma,axis=1),
                         lambda d: np.linalg.norm(d/sigma,axis=1),
                         lambda d: np.sqrt(np.maximum(0,(d@precision*d).sum(1)))]
            for method,distance in zip(["Euclidean","standardised maximum","diagonal Mahalanobis","full Mahalanobis"],distances):
                audit["variants"] += 1
                dist = distance(example-centre)
                lower, upper = -np.inf, np.inf
                for offset,n,pct in zip(offsets,lengths,TARGET_PERCENT.values()):
                    v = np.sort(dist[offset:offset+n])
                    low_n = ((2*pct-1)*n+199)//200
                    high_n = ((2*pct+1)*n+199)//200 - 1
                    lower,upper = max(lower,v[low_n-1]),min(upper,v[high_n])
                if lower>=upper:
                    continue
                audit["possible_common_radius_for_examples"] += 1
                v = np.split(distance(all_pixels-centre),starts[1:])
                half = np.array([np.partition(a,len(a)//2)[len(a)//2] for a in v])
                four_fifths = np.array([np.partition(a,4*len(a)//5)[4*len(a)//5] for a in v])
                edges = np.unique(np.r_[lower,half,four_fifths])
                for r in edges[(edges>=lower)&(edges<upper)]:
                    floor=half<=r
                    if floor.sum()==25 and (four_fifths<=r).sum()==6 and (floor&tan).sum()==16:
                        ui_n = int((floor&batch).sum())
                        named_n = int((floor&batch&named).sum())
                        audit["match_ui_definition"] += int(ui_n==16)
                        audit["match_named_definition"] += int(named_n==16)
                        if ui_n == 16 or named_n == 16:
                            key = tuple(ids[i] for i in np.flatnonzero(floor))
                            row = sets.setdefault(key,dict(floor_ids=list(key),ui_batch_count=ui_n,
                                ui_batch_ids=[ids[i] for i in np.flatnonzero(floor&batch)],fits=[]))
                            row["fits"].append(dict(sample=sample,side=side,trim=trim,centre=centre.tolist(),
                                                    method=method,radius=float(r)))
    audit["possible_sets"]=list(sets.values())
    return audit


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--photo", type=Path, required=True)
    parser.add_argument("--original-response", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args=parser.parse_args()
    image=np.asarray(Image.open(args.photo).convert("RGB"))
    dets=json.loads(args.original_response.read_text())["detections"]
    ids=[d["id"] for d in dets]
    if len(ids)!=333 or len(set(ids))!=len(ids):
        raise ValueError("This reconciliation expects the 333 original detections")
    batch,named,tan=predicates(dets)
    sets,axis,radial={},{},{}
    samples=list(background_samples(image,dets))
    for raster in ["opencv","pillow","pixel_centres"]:
        rows=pixels_by_detection(image,dets,raster)
        axis[raster]=collect_axis_fits(rows,raster,ids,batch,named,tan,sets)
        radial[raster]=radial_audit(rows,ids,batch,named,tan,samples)
    possible=list(sets.values())
    for row in possible:
        row["parameterizations"]=len(row["fits"])
    support=[set(row["floor_ids"]) for row in possible]
    order=lambda pool:[i for i in ids if i in pool]
    all_sets={}
    for family,entries in [("axis", possible), *((r, a["possible_sets"]) for r,a in radial.items())]:
        for row in entries:
            key=tuple(row["floor_ids"])
            merged=all_sets.setdefault(key, dict(floor_ids=list(key), ui_batch_count=row["ui_batch_count"],
                ui_batch_ids=row["ui_batch_ids"], named_batch_count=sum(
                    (i in key and ok) for i,ok in zip(ids,(batch & named).tolist())), fit_families=[]))
            merged["fit_families"].append(family)
    all_possible = [r for r in all_sets.values() if r["named_batch_count"]==16]
    all_support = [set(r["floor_ids"]) for r in all_possible]
    report=dict(scope="Archived 333 raw predictions only. Fits are possible numerical reconstructions, not floor ground truth.",
        requested=dict(centre= CENTRE.tolist(),examplesPercent=TARGET_PERCENT,over50=25,over80=6,tan=16,batch=16),
        axis_search=dict(integerHalfWidths=[MIN_HALF,MAX_HALF],endpointShifts=[-1,0,1],
                         interval="C-half <= channel <= C+half+shift (each channel independent)",summary=axis),
        radial_search=dict(summary=radial,methods=["Euclidean","standardised maximum","diagonal Mahalanobis","full Mahalanobis"],
            sampling="Fit RGB covariance outside all original polygons in corners, lower corners, bottom strip, border strips, all gaps. Widths 12,24,48,80,120,160,220. Joint marginal trimming 0%,2%,5%,10%. Fit any common radius, with centre supplied, +/-0.49, or empirical centre within four units."),
        batch_definition="Uncertain, first public candidate is a real part, finite score >=0.05. Named variant additionally requires public part != other.",
        possible_sets=possible, all_possible_sets=all_possible,
        exact_ui_possible_sets=[r for r in all_sets.values() if r["ui_batch_count"]==16],
        all_floor_intersection=order(set.intersection(*all_support)) if all_support else [],
        all_floor_union=order(set.union(*all_support)) if all_support else [],
        floor_intersection=order(set.intersection(*support)) if support else [],
        floor_union=order(set.union(*support)) if support else [])
    args.output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")


if __name__=="__main__":
    main()
