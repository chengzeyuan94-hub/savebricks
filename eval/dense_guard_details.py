"""Ground-truth stud pitch, same-colour object recall and independent IoU audit."""
from __future__ import annotations

import argparse
import json
import pickle
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from api.background import filter_background
from api.dense_surface import dense_context, filter_dense_surface
from api.nonbrick import NonBrickHead
from api.photo_quality import photo_quality
from api.shape import ShapeClassifier
from eval.background_guard import crop_key, unpack


def overlap_pairs(packed, labels, areas):
    pairs = []
    for i, d in enumerate(packed):
        _, (x,y,w,h), bits = d["_mask"]
        mask = np.unpackbits(bits, count=w*h).reshape(h,w).astype(bool)
        labs = labels[y:y+h,x:x+w][mask]
        ids, counts = np.unique(labs,return_counts=True)
        for iid, n in zip(ids,counts):
            if not iid: continue
            iou = n / (len(labs)+areas[iid]-n)
            if iou >= .5: pairs.append((float(iou),i,int(iid)))
    return sorted(pairs,reverse=True)


def matched_ids(pairs, accepted):
    dets, ids = set(), set()
    for _,di,iid in pairs:
        if di in accepted and di not in dets and iid not in ids:
            dets.add(di)
            ids.add(iid)
    return ids


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--challenge",type=Path,required=True)
    parser.add_argument("--manifest",type=Path,required=True)
    parser.add_argument("--cache",type=Path,required=True)
    parser.add_argument("--fallback-cache", type=Path, help="verify the three fallback policies against their paired scores")
    parser.add_argument("--output",type=Path,required=True)
    args=parser.parse_args()
    head=NonBrickHead.load(".")
    shape=ShapeClassifier(".",weights="api/artifacts",device="cpu")
    classes=set(json.loads(Path("catalog/classes-23.json").read_text())["classes"])
    result=[]
    for meta in json.loads(args.manifest.read_text()):
        family,stem=meta["family"],meta["scene"]
        scene=args.challenge/family
        file=pickle.loads((args.cache/(family+"_"+stem+".pkl")).read_bytes())
        dets=[unpack(r) for r in file["dets"]]
        image=Image.open(scene/"img"/(stem+".jpg")).convert("RGB")
        arr=np.asarray(image)
        colours=np.asarray(Image.open(scene/"inst"/(stem+".png")).convert("RGB"),dtype=np.uint32)
        labels=colours[:,:,0]+256*colours[:,:,1]+65536*colours[:,:,2]
        target={r["id"] for r in json.loads((scene/"meta"/(stem+".json")).read_text())["instances"]
                if r["visible_frac"]>=.6 and r["part"] in classes}
        camouflage=set(meta["targetCamouflageIds"])
        pairs=overlap_pairs(file["dets"], labels,np.bincount(labels.ravel()))
        shape.embed_crops=lambda crops: np.stack([file["embeds"][crop_key(c)] for c in crops])
        metrics=shape.classify_detections(image,dets)
        active,short,density=dense_context(image.size,dets)
        quality=photo_quality(image.size,dets,metrics,{"density_per_megapixel":density})
        row=dict(family=family,image=stem,rawCandidates=len(dets),candidatesPerMP=round(density,1),
                 medianBoxShortSide=round(short,1),denseBranchActive=active,truthPitch=meta["targetPixelPitchQuantiles"],
                 rawApiQuality=quality,targets=len(target),camouflageTargets=len(camouflage),matched={})
        index={d["id"]:i for i,d in enumerate(dets)}
        gate,_=filter_background(image,dets)
        dense,_=filter_dense_surface(image,dets,[dict(d) for d in gate])
        before_ids = matched_ids(pairs, set(index.values()))
        outputs = [("before", dets, args.cache)]
        for name, kept in [("gate", gate), ("dense-gate", dense)]:
            scores = head.predict(arr, kept)
            named = [d for d, score in zip(kept, scores, strict=True) if score < head.threshold]
            outputs.extend([(name, kept, args.cache), (name.replace("gate", "combined"), named, args.cache)])
        if args.fallback_cache:
            # In these policies the rejection head sees every original SAM proposal.
            scores = head.predict(arr, dets)
            safe = [d for d, score in zip(dets, scores, strict=True) if score < head.threshold]
            dense_ids = {d["id"] for d in dense}
            outputs.extend([
                ("context-combined", [d for d in safe if d["id"] in dense_ids], args.fallback_cache),
                ("review-head", safe, args.fallback_cache),
                ("review-only", dets, args.fallback_cache),
            ])
        for mode, kept, directory in outputs:
            ids = matched_ids(pairs, {index[d["id"]] for d in kept})
            matched = len(target & ids)
            official = file["before"] if mode == "before" else json.loads(
                (directory / (family + "_" + stem + "_" + mode + ".json")).read_text())["after"]
            if (matched, len(kept)) != (official["matched"], official["detections"]):
                raise RuntimeError(f"Independent matching disagrees: {family}/{stem}/{mode}")
            row["matched"][mode] = {"all": matched, "camouflaged": len(camouflage & ids)}
            if args.fallback_cache:
                row["matched"][mode]["other"] = len((target - camouflage) & ids)
                row["matched"][mode]["lostCamouflageIds"] = sorted(camouflage & (before_ids - ids))
                row["matched"][mode]["lostOtherIds"] = sorted((target - camouflage) & (before_ids - ids))
                row["matched"][mode]["gainedTargetIds"] = sorted(target & (ids - before_ids))
        result.append(row)
    args.output.write_text(json.dumps(result,indent=2)+"\n")


if __name__=="__main__":
    main()
