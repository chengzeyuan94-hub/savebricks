"""Develop on one low-resolution synthetic split, lock once, then read the holdout split."""
from __future__ import annotations

import argparse
import hashlib
import itertools
import json
import time
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from api.background import _operating_point, estimate_surface, proposal_features
from api.dense_surface import absolute_relief, dense_context, gap_signals
from eval.calibrate_background import mask_det
from eval.tune_pipeline_val import validation_images


def collection():
    previous = json.loads(Path("evidence/recog-background/calibration.json").read_text())
    used = {(r["source"],r["stem"]) for r in previous["scenes"]}
    official = validation_images("catalog/classes-23.json",2500,8000,1600,.28)
    for key, held in official.items():
        used.update((str(d),s) for d,s in held)
    choices = {}
    for d in (Path("data/synth-bl/train-crowded"), Path("data/synth/train-crowded")):
        for p in sorted((d/"meta").glob("*.json")):
            if (str(d),p.stem) in used:
                continue
            meta = json.loads(p.read_text())
            fam = meta["background"]["family"]
            material = {"carpet":"carpet","weave":"carpet","wood":"wood","paper":"light-table","plain":"light-table"}.get(fam)
            if material is None:
                continue
            choices.setdefault((str(d),material),[]).append(p.stem)
    for (source,mat),stems in sorted(choices.items()):
        ranked = sorted(stems,key=lambda st:hashlib.sha256(f"bg-dense-independent-38140/{source}/{st}".encode()).digest())
        for i,st in enumerate(ranked[:6]):
            yield Path(source),mat,st,"development" if i<3 else "holdout",6+i%3


def pack(directory,material,stem,px):
    rng = np.random.default_rng(int(stem)+361749)
    cam = json.loads((directory/"meta"/(stem+".json")).read_text())["camera"]
    orig = cam.get("px_per_stud", cam.get("px_per_1x2",0)/2)
    image = Image.open(directory/"img"/(stem+".jpg")).convert("RGB")
    size = tuple(max(1,round(x*px/orig)) for x in image.size)
    rgb = np.asarray(image.resize(size,Image.Resampling.LANCZOS)).copy()
    inst = np.asarray(Image.open(directory/"inst"/(stem+".png")).convert("RGB").resize(size,Image.Resampling.NEAREST),np.uint32)
    grid = inst[...,0]+256*inst[...,1]+65536*inst[...,2]
    ground = grid==0
    tone = np.median(rgb[ground][::13],axis=0)
    if material=="light-table":
        # A pale tabletop with the original lighting, contact shadows and grain.
        rgb[ground] = np.uint8(np.clip(rgb[ground].astype(float)-tone+np.array([211,207,200]),0,255))
        tone=np.array([211,207,200])
    labels,n = np.unique(grid,return_counts=True)
    labels=labels[(labels!=0)&(n>=18)]
    rng.shuffle(labels)
    rows=[]
    for i,lab in enumerate(labels):
        raw=grid==lab
        same=i%5==0
        if same:
            pix=rgb[raw].astype(float)
            rgb[raw]=np.clip(tone+pix-np.median(pix,axis=0),0,255).astype(np.uint8)
        noisy = raw.astype(np.uint8)
        delta=rng.choice([0,0,1,-1])
        if delta:
            op=cv2.dilate if delta==1 else cv2.erode
            other=op(noisy,np.ones((3,3),np.uint8)).astype(bool)
            if (other&raw).sum()>=.6*(other|raw).sum():
                noisy=other
        rows.append((mask_det(noisy.astype(bool)),"brick",same,raw))
    gy,gx=np.where(ground)
    donors=[r[0] for r in rows]
    if not donors or not len(gx):
        return rgb,rows
    # Translate plausible object-shaped outlines to free surface; half of the resulting
    # negatives must have other pieces contaminating 20–50% of their mask.
    counts=[0,0]
    for j in range(800):
        if min(counts)>=15:
            break
        k=rng.integers(len(gx)); x,y=gx[k],gy[k]
        donor=donors[rng.integers(len(donors))]
        u,v,w,h=donor['bbox']
        if w*h>3000:
            continue
        x=max(0,min(size[0]-w,x-w//2)); y=max(0,min(size[1]-h,y-h//2))
        sub=donor['mask'][v:v+h,u:u+w].copy()
        if j%2==0:
            sub &= cv2.dilate(ground[y:y+h,x:x+w].astype(np.uint8), np.ones((3,3),np.uint8)).astype(bool)
        if sub.sum()<16:
            continue
        share=ground[y:y+h,x:x+w][sub].mean()
        mixed=share<.8
        if share<=.5 or counts[int(mixed)]>=15:
            continue
        mask=np.zeros(grid.shape,bool);mask[y:y+h,x:x+w]=sub
        counts[int(mixed)]+=1
        rows.append((mask_det(mask),"surface",bool(mixed),mask))
    return rgb,rows


def base_score(f,cfg):
    if .4*f[0]+.6*f[1]<cfg["minimum_share"]:
        return 0.
    z=cfg["intercept"]
    for tree in cfg["trees"]:
        node=tree[0]
        while len(node)>1:
            ix,cut,l,r=node;node=tree[l if f[ix]<=cut else r]
        z+=node[0]
    return 1/(1+np.exp(-z))


def observations(scenes):
    rows=[];summary=[]
    base=_operating_point()
    for directory,mat,stem,split,px in scenes:
        rgb,proposals=pack(directory,mat,stem,px)
        ds=[d for d,_,_,_ in proposals]
        active,median,density=dense_context(rgb.shape[:2][::-1],ds)
        t=time.monotonic();surface=estimate_surface(rgb,ds)
        for d,label,same,truth in proposals:
            f=proposal_features(surface,d); score=base_score(f,base)
            # Independent physical control: high contrast in multiple interior pixels of
            # the *true* instance mask, measured on its recoloured original pixels.
            region=d['bbox']; x,y,w,h=region
            inner=cv2.erode(truth.astype(np.uint8),np.ones((3,3),np.uint8)).astype(bool)
            if inner.sum()<8:inner=truth
            contrasts=surface.detail[inner]
            strong=bool(label=="brick" and same and (contrasts>4.).mean()>=.20)
            rows.append((mat,label,same,strong,score,*gap_signals(f),absolute_relief(surface,d),active))
        summary.append({"directory":str(directory),"stem":stem,"material":mat,"px_per_stud":px,
                        "active":active,"median_short_side":round(median,2),"density":round(density,1),
                        "candidates":len(ds),"s_scoring_fixture":round(time.monotonic()-t,3)})
    return rows,summary


def tally(rows,cfg):
    out={"bricks":0,"same_colour":0,"strong_same_colour":0,"background":0,"mixed_background":0,
         "base_bricks_lost":0,"base_background_removed":0,"extra_bricks_lost":0,"extra_same_lost":0,
         "extra_strong_lost":0,"extra_background_removed":0,"extra_mixed_removed":0,"extra_reviewed_bricks":0,
         "extra_reviewed_background":0}
    base=_operating_point()
    for _,label,same,strong,score,share,relief,outline,abs_relief,active in rows:
        brick=label=="brick"
        out["bricks" if brick else "background"]+=1
        out["same_colour"]+=int(brick and same)
        out["strong_same_colour"]+=int(strong)
        out["mixed_background"]+=int(not brick and same)
        if score>=base["reject"]:
            out["base_bricks_lost" if brick else "base_background_removed"]+=1
            continue
        if not active or relief>cfg["max_relief"] or outline>cfg["max_outline"] or abs_relief>cfg["max_absolute"]:
            continue
        if score>=base["review"] and share>=cfg["min_share"]:
            out["extra_bricks_lost" if brick else "extra_background_removed"]+=1
            out["extra_same_lost"]+=int(brick and same)
            out["extra_strong_lost"]+=int(strong)
            out["extra_mixed_removed"]+=int(not brick and same)
        elif share>=cfg["review_share"] and score<base["review"]:
            out["extra_reviewed_bricks" if brick else "extra_reviewed_background"]+=1
    return out


def eligible(m):
    return (m["extra_bricks_lost"]<=.005*m["bricks"] and m["extra_same_lost"]<=.01*m["same_colour"]
            and m["extra_strong_lost"]==0 and m["extra_background_removed"]>0)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--config",type=Path,required=True)
    args=parser.parse_args()
    scenes=list(collection())
    dev,dev_scenes=observations(s for s in scenes if s[3]=="development")
    settings=[]
    for share,relief,outline,absolute in itertools.product([.50,.6,.7,.8,.9],[.02,.06,.12],[.1,.25,.45],[.015,.04,.08,.12]):
        cfg={"min_share":share,"review_share":max(.42,share-.12),"max_relief":relief,"max_outline":outline,"max_absolute":absolute}
        m=tally(dev,cfg)
        if eligible(m):
            settings.append((m["extra_mixed_removed"]+m["extra_background_removed"],-m["extra_bricks_lost"],cfg,m))
    if not settings:
        raise ValueError("No development setting passes the stopping rule")
    _,_,cfg,dev_stats=max(settings,key=lambda a:a[:2])
    args.config.write_text(json.dumps(cfg,indent=2)+"\n")
    # The selected numeric thresholds are on disk before any holdout image is opened.
    hold,hold_scenes=observations(s for s in scenes if s[3]=="holdout")
    hold_stats=tally(hold,cfg)
    mat={m:tally([r for r in hold if r[0]==m],cfg) for m in ["wood","carpet","light-table"]}
    report={"registered_rule":"Extra brick loss <=0.5 percentage points, same-colour <=1 point, strong same-colour zero extra loss, and positive background removals on held-out scenes. No real images used.",
            "proposal_source":"GT masks jittered and translated to surface/gaps, not actual SAM end-to-end counts",
            "config":cfg,"development":dev_stats,"holdout":hold_stats,"holdout_by_material":mat,
            "holdout_pass":eligible(hold_stats),"development_scenes":dev_scenes,"holdout_scenes":hold_scenes}
    args.out.write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps({k:report[k] for k in ["config","development","holdout","holdout_pass"]}),flush=True)


if __name__=="__main__":
    main()
