"""Independent small-stud stress piles with exact visible masks and cast shadows.

Foregrounds are filmed by the Blender renderer, then depth-composited at known
scale. Every physical instance has its own ID, even when it uses the same mould.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from background_scenes import FAMILIES, SOURCES, texture


def silhouettes(source, stems):
    bank = []
    for stem in stems:
        meta = json.loads((source / "meta" / (stem + ".json")).read_text())
        rgb = np.asarray(Image.open(source / "img" / (stem + ".jpg")).convert("RGB"))
        id_rgb = np.asarray(Image.open(source / "inst" / (stem + ".png")).convert("RGB"), dtype=np.int32)
        ids = id_rgb[:,:,0] + 256*id_rgb[:,:,1] + 65536*id_rgb[:,:,2]
        for item in meta["instances"]:
            if item["visible_frac"] < .97 or item["visible_px"] < 100:
                continue
            x,y,w,h = item["bbox"]
            alpha = (ids[y:y+h,x:x+w] == item["id"]).astype(np.float32)
            if not alpha.any() or not x or not y or x+w >= ids.shape[1] or y+h >= ids.shape[0]:
                continue
            bank.append((rgb[y:y+h,x:x+w].copy(), alpha, item, meta["camera"]["px_per_stud"]))
    if len(bank) < 30:
        raise ValueError("Insufficient isolated 3-D silhouettes in the held-out source split")
    return bank


def compose(source, stems, out, family, index, palette, classes):
    seed = 88190000 + 1759*FAMILIES.index(family) + index
    rng = np.random.default_rng(seed)
    width, height = 720, 864
    central_pps = (7.1, 8.8)[index]
    rgb = texture(family,width,height,seed+26791,(index+FAMILIES.index(family))%3).astype(np.float32)
    backdrop = np.median(rgb[::8,::8].reshape(-1,3),axis=0)
    camo_colour = min(palette, key=lambda c: float(np.linalg.norm(palette[c]-backdrop)))
    ids = np.zeros((height,width),np.uint16)
    bank = silhouettes(source, stems)
    instances, camouflaged = [], []
    # Concentrate repeated layers in a central heap, keep gaps, loose outliers and margins.
    for i in range((1250, 1000)[index]):
        img, alpha, item, authored_pps = bank[rng.integers(len(bank))]
        pps = central_pps * rng.uniform(.90,1.10)
        scale = pps/authored_pps
        w,h = max(2,round(img.shape[1]*scale)), max(2,round(img.shape[0]*scale))
        # Premultiply before subsampling so outside colours cannot bleed onto the piece.
        sub = cv2.resize(alpha,(w,h),interpolation=cv2.INTER_AREA)
        block = cv2.resize(img.astype(np.float32)*alpha[:,:,None],(w,h),interpolation=cv2.INTER_AREA)
        block /= np.maximum(sub[:,:,None],1e-5)
        # 180-degree rotation preserves the photographed upright projection.
        if rng.random()<.5:
            block,sub=block[::-1,::-1].copy(),sub[::-1,::-1].copy()
        mask = sub >= .5
        if mask.sum() < 6:
            continue
        if rng.random() < .78:
            angle = rng.uniform(0, 2*np.pi)
            radius = np.sqrt(rng.random())
            x=width*(.51+.44*radius*np.cos(angle))
            y=height*(.49+.43*radius*np.sin(angle))
        else:
            x=rng.normal(width*.49, width*.105)
            y=rng.normal(height*.51, height*.125)
        x=int(np.clip(x-w/2,0,width-w))
        y=int(np.clip(y-h/2,0,height-h))
        iid=len(instances)+1
        colour = item["colour"]
        if rng.random()<.15:
            block=np.clip(block-np.median(block[mask],axis=0)+backdrop,0,255)
            colour=camo_colour
            camouflaged.append(iid)
        # Stamp a soft offset shadow on the support surface, including underlying pieces.
        pad=5
        x0,y0=max(0,x-pad),max(0,y-pad)
        x1,y1=min(width,x+w+pad+4),min(height,y+h+pad+4)
        smear=np.zeros((y1-y0,x1-x0),np.float32)
        sx,sy=x-x0+2,y-y0+3
        bw,bh=min(w,x1-x0-sx),min(h,y1-y0-sy)
        if bw>0 and bh>0:
            smear[sy:sy+bh,sx:sx+bw] = sub[:bh,:bw]
            rgb[y0:y1,x0:x1] *= 1-.28*cv2.GaussianBlur(smear,(0,0),1.7)[:,:,None]
        dst=rgb[y:y+h,x:x+w]
        dst[:] = dst*(1-sub[:,:,None])+block*sub[:,:,None]
        ids[y:y+h,x:x+w][mask]=iid
        instances.append(dict(id=iid,part=item["part"],colour=colour,pose=item.get("pose","unknown"),
                              bbox=[x,y,w,h],full_px=int(mask.sum()),px_per_stud=round(pps,3)))
    pixel_counts=np.bincount(ids.ravel(),minlength=len(instances)+1)
    visible=[]
    for row in instances:
        n=int(pixel_counts[row["id"]])
        if n:
            visible.append(dict(row,visible_px=n,visible_frac=round(n/row["full_px"],6)))
    target=[r for r in visible if r["visible_frac"]>=.6 and r["part"] in classes]
    stats=dict(family=family,scene=f"pile-{index}",layoutSeed=seed,materialSeed=seed+26791,
               sourceStems=stems,sourcePool=len(bank),placed=len(instances),visible=len(visible),
               targets=len(target),targetsCamouflaged=sum(r["id"] in camouflaged for r in target),
               targetPixelPitchQuantiles=np.percentile([r["px_per_stud"] for r in target],[5,50,95]).round(2).tolist(),
               foregroundFraction=round(1-np.mean(ids==0),4),width=width,height=height)
    dest=out/family
    for folder in ["img","meta","inst"]:(dest/folder).mkdir(parents=True,exist_ok=True)
    paths=[dest/k/(stats["scene"]+ext) for k,ext in [("img",".jpg"),("inst",".png"),("meta",".json")]]
    Image.fromarray(np.clip(rgb,0,255).astype(np.uint8)).save(paths[0],quality=89)
    encoded=np.stack([(ids%256).astype(np.uint8),(ids//256).astype(np.uint8),np.zeros_like(ids,np.uint8)],axis=-1)
    Image.fromarray(encoded).save(paths[1])
    paths[2].write_text(json.dumps(dict(width=width,height=height,guard_subset="test-crowded",
        camera=dict(px_per_stud=central_pps),guard=stats,instances=visible)))
    stats["targetCamouflageIds"]=[r["id"] for r in target if r["id"] in camouflaged]
    stats["sha256"]={p.suffix:hashlib.sha256(p.read_bytes()).hexdigest() for p in paths}
    return stats


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source",type=Path,default=Path("data/synth-bl/test-spread"))
    parser.add_argument("--out",type=Path,required=True)
    args=parser.parse_args()
    cv2.setNumThreads(1)
    palette={c["code"]:np.frombuffer(bytes.fromhex(c["rgb"].lstrip("#")),dtype=np.uint8)
             for c in json.loads(Path("catalog/colours.json").read_text())["colours"]}
    classes=set(json.loads(Path("catalog/classes-23.json").read_text())["classes"])
    excluded={f"{n:06d}" for _,n in SOURCES}
    stems=sorted(p.stem for p in (args.source/"meta").glob("*.json") if p.stem not in excluded)
    # Distinct 3-D photographs for each of the six outputs, disjoint even across materials.
    splits=np.array_split(np.random.default_rng(51380177).permutation(stems),6)
    manifest=[]
    for j,family in enumerate(FAMILIES):
        for i in range(2):
            stats=compose(args.source,splits[2*j+i].tolist(),args.out,family,i,palette,classes)
            manifest.append(stats)
            print(f'{family} {i}: {stats["targets"]} targets, visible foreground {stats["foregroundFraction"]}',flush=True)
    (args.out/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n")


if __name__ == "__main__":
    main()
