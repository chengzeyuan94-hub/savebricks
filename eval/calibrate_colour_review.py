"""Calibrate post-classification individual review on independently drawn synthetic fixtures."""
import argparse
import hashlib
import itertools
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
import torch

from api.background import filter_background
from api.colour import ColourMatcher
from api.colour_review import batch_candidate, colour_context, flag_colour_review, needs_review, review_features
from api.dense_surface import filter_dense_surface
from api.nonbrick import NonBrickHead
from api.shape import ShapeClassifier
from api.segment import BrickSegmenter, MaskItem
from eval.calibrate_dense_surface import pack
from eval.tune_pipeline_val import validation_images


def fixtures():
    source=Path("data/synth-bl/train-spread")
    excluded={(r["source"],r["stem"]) for r in json.loads(Path("evidence/recog-background/calibration.json").read_text())["scenes"]}
    for held in validation_images("catalog/classes-23.json",2500,8000,1600,.28).values():
        excluded.update((str(d),s) for d,s in held)
    groups={}
    for p in sorted((source/"meta").glob("*.json")):
        if (str(source),p.stem) in excluded: continue
        j=json.loads(p.read_text())
        material={"carpet":"carpet","wood":"wood","paper":"light-table"}.get(j["background"]["family"])
        if material is not None and len(j["instances"])>=12:
            groups.setdefault(material,[]).append(p.stem)
    for material, stems in sorted(groups.items()):
        order=sorted(stems,key=lambda s:hashlib.sha256(f"new-post-colour-batch-70193/{source}/{s}".encode()).digest())
        if len(order)<12: raise RuntimeError("too few independent scenes: "+material)
        for i,stem in enumerate(order[:12]):
            yield source,material,stem,"development" if i in (0,1,4,5,6,7) else "holdout"


def collect(scenes, models, run_check):
    head,shape,colour=models
    parts={r["id"]:r["kind"] for r in json.loads(Path("catalog/parts.json").read_text())["parts"]}
    rows=[]; summary=[]
    for directory,material,stem,_ in scenes:
        j=json.loads((directory/"meta"/(stem+".json")).read_text())
        pitch=j["camera"]["px_per_stud"]*min(1,1100/max(j["height"],j["width"]))
        rgb,proposals=pack(directory,material,stem,pitch)
        pil=Image.fromarray(rgb)
        inst=np.asarray(Image.open(directory/"inst"/(stem+".png")).convert("RGB").resize(pil.size,Image.Resampling.NEAREST), np.uint32)
        grid=inst[...,0]+256*inst[...,1]+65536*inst[...,2]
        meta={a["id"]:a for a in j["instances"]}
        ds=[]; labels={}
        lum=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY).astype(np.float32)
        hp=np.abs(lum-cv2.GaussianBlur(lum,(0,0),1.35))
        for i,(d,label,same,truth) in enumerate(proposals):
            d["id"]=f"d{i}"
            if run_check:
                # Exercise the public polygon and main-component bbox on independent held-out
                # images, exactly as a real SAM proposal would reach the API.
                poly,bbox,_=BrickSegmenter.polygon_and_bbox(MaskItem(d["mask"],(0,0),1.),rgb.shape[:2])
                d.update(polygon=poly,bbox=bbox)
            ds.append(d)
            tile=strong=False
            if label=="brick":
                yy,xx=np.nonzero(truth)
                a=meta[int(grid[yy[0],xx[0]])]
                tile=parts.get(a["part"])=="tile" and a.get("pose")=="up"
                inner=cv2.erode(truth.astype(np.uint8),np.ones((3,3),np.uint8)).astype(bool)
                strong=bool(same and a.get("pose")=="up" and not tile and inner.sum()>=8 and (hp[inner]>6).mean()>=.1)
            labels[d["id"]]=(label,same,tile,strong)
        kept,_=filter_background(pil,ds)
        kept,_=filter_dense_surface(pil,ds,kept)
        probs=head.predict(rgb,kept)
        kept=[d for d,p in zip(kept,probs) if p<head.threshold]
        # Enrich difficult and smooth true controls while limiting frozen DINO CPU cost.
        # The synthetic negatives are all scored. A fixed cap samples other true objects.
        positive=[d for d in kept if labels[d["id"]][0]=="brick"]
        negative=[d for d in kept if labels[d["id"]][0]=="surface"]
        positive.sort(key=lambda d:(not labels[d["id"]][2] and not labels[d["id"]][1],d["id"]))
        sampled=positive[:24]+negative
        shape.classify_detections(pil,sampled)
        colour.analyse(pil,sampled)
        context=colour_context(pil,ds)
        before={d["id"]:bool(d.get("background_risk")) for d in sampled}
        start=len(rows)
        for d in sampled:
            label,same,tile,strong=labels[d["id"]]
            sh=d.get("shape"); eligible=bool(batch_candidate(d))
            f=review_features(context,d) if eligible else None
            rows.append({"material":material,"stem":stem,"id":d["id"],"label":label,"same":bool(same),
                         "tile":tile,"strong":strong,"eligible":eligible,"confident":bool(sh and not sh.uncertain),
                         "features":f,"previously_risk":before[d["id"]]})
        if run_check:
            expected={r["id"] for r in rows[start:] if r["eligible"] and needs_review(r["features"],run_check)}
            result,stats=flag_colour_review(pil,ds,sampled)
            assert result is sampled and {d["id"] for d in result if d.get("background_risk") and not before[d["id"]]}==expected
            assert stats["extra_individual_review"]==len(expected)
        summary.append({"stem":stem,"directory":str(directory),"material":material,"pitch":round(pitch,2),
                        "proposals":len(ds),"after_gate_dense_head":len(kept),"classified":len(sampled)})
        print(stem,material,len(sampled),sum(r["eligible"] for r in rows[start:] if r["label"]=="surface"), flush=True)
    return rows,summary


def tally(rows, cfg):
    keys=("brick","same","strong","tile","surface","mixed","previously_risk","confident")
    result={k:{"seen":0,"batch":0,"extra_single":0} for k in keys}
    for r in rows:
        brick=r["label"]=="brick"
        groups={"brick":brick,"same":brick and r["same"],"strong":r["strong"],"tile":r["tile"],"surface":not brick,
                "mixed":not brick and r["same"],"previously_risk":r["previously_risk"],"confident":r["confident"]}
        flag=r["eligible"] and needs_review(r["features"],cfg)
        for k,on in groups.items():
            if on:
                result[k]["seen"]+=1
                result[k]["batch"]+=int(r["eligible"])
                result[k]["extra_single"]+=int(flag)
    return result


def passes(r, dev=False):
    def below(k, max_fraction):
        return r[k]["extra_single"] <= max_fraction*r[k]["batch"]
    return (r["brick"]["batch"]>=20 and r["surface"]["batch"]>=4
            and r["surface"]["extra_single"]>=max(2,.2*r["surface"]["batch"])
            and below("brick", .12 if dev else .15) and below("strong",.20) and below("tile",.25))


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--stage",choices=("development","holdout"),required=True)
    p=parser.parse_args()
    root=Path(".").resolve(); files=Path("evidence/recog-background")
    cfg_path=Path("api/colour-review-calibration.json")
    output=files/("colour-review-"+p.stage+".json")
    if output.exists(): raise RuntimeError("Fresh run required to avoid overwriting split")
    if p.stage=="development" and cfg_path.exists(): raise RuntimeError("Existing frozen threshold")
    cfg=json.loads(cfg_path.read_text()) if p.stage=="holdout" else None
    torch.set_num_threads(3);cv2.setNumThreads(1)
    models=(NonBrickHead.load(root),ShapeClassifier(root,weights=root/"api/artifacts",device="cpu"),ColourMatcher(root))
    rows,sites=collect((s for s in fixtures() if s[-1]==p.stage),models,cfg)
    if p.stage=="development":
        options=[]
        for dist,cat,relief,rim,absolute,outline in itertools.product([.42,.65,1.],[.8,1.2],[.08,.24,.5],[.25,.7],[.04,.10,.18,.35],[.12,.3,.55]):
            trial={"distance":dist,"catalogue":cat,"catalogue_pixels":1.5,"relief":relief,"rim":rim,"absolute":absolute,"outline":outline}
            r=tally(rows,trial)
            if passes(r,True):
                options.append((r["surface"]["extra_single"],-r["strong"]["extra_single"],-r["brick"]["extra_single"],trial))
        if not options:
            output.write_text(json.dumps({"passed":False,"sites":sites,"rows":rows},indent=2)+"\n")
            print("No policy passed pre-specified development conditions",flush=True)
            return
        cfg=max(options,key=lambda a:a[:3])[-1]
        cfg_path.write_text(json.dumps(cfg,indent=2)+"\n")
    m=tally(rows,cfg)
    report={"stage":p.stage,"config":cfg,"passed":passes(m,p.stage=="development"),"groups":m,"scenes":sites,
            "by_material":{mat:tally([r for r in rows if r["material"]==mat],cfg) for mat in sorted({r["material"] for r in rows})},
            "rows":rows}
    output.write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps({k:report[k] for k in ("stage","config","passed","groups")}),flush=True)


if __name__=="__main__":
    main()
