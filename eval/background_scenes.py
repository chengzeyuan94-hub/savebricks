"""Build the independent paired floor/carpet/table challenge (no real photo assets).

The same six held-out 3-D foregrounds appear on each material, with disjoint material
seeds. Four image variants retain the whole rendered scene; two place the scene at
half scale, deliberately creating small studs and larger exposed background gaps.
Masks and instance identities are retained without deriving ground truth from RGB.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

SOURCES = [("test-spread", 3), ("test-crowded", 7), ("test-spread", 29),
           ("test-crowded", 41), ("test-spread", 46), ("test-crowded", 30)]
FAMILIES = ("wood", "carpet", "light-table")


def texture(family, width, height, seed, style):
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[:height, :width].astype(np.float32)
    fine = rng.normal(size=x.shape).astype(np.float32)
    def field(nx, ny):
        return cv2.resize(rng.normal(size=(ny, nx)).astype(np.float32),
                          (width, height), interpolation=cv2.INTER_CUBIC)
    if family == "wood":
        base = [(183,144,107), (157,124,101), (199,177,149)][style]
        grain = field(14, 200)
        shade = 5*grain + 4*np.sin(y*.47 + 3*field(7,12)) + 2*fine
        period = height//(5+style)
        yy = (y + x*(style-1)*.07) % period
        shade += np.where(yy<2, -29, np.where(yy<4, 9, 0))
        for i in range(3):
            cx, cy = rng.uniform(0,width), rng.uniform(0,height)
            dist = np.sqrt(((x-cx)/26)**2 + ((y-cy)/8)**2)
            shade += np.cos(dist*7)*13*np.exp(-dist*.55)
    elif family == "carpet":
        base = [(146,142,133), (134,154,170), (159,122,112)][style]
        shade = 4*field(25,24) + 12*field(width//3,height//3) + 7*fine
        warp = x*.72 + .24*y + field(8,8)
        shade += 6*np.cos(warp) + 5*np.sin(y*1.6 + np.sin(warp))
        for _ in range(300):
            px, py = rng.integers(width), rng.integers(height)
            dx, dy = rng.integers(-10,11), rng.integers(3,12)
            cv2.line(shade, (int(px),int(py)),(int(px+dx),int(py+dy)), float(rng.uniform(-22,20)),1)
    else:
        base = [(217,215,207), (227,214,198), (205,213,216)][style]
        shade = 2.1*fine + 2.7*field(12,9)
        # Faint utensil scratches and a mug ring on a non-uniform pale finish.
        for _ in range(30):
            px, py = rng.integers(width), rng.integers(height)
            dx = rng.integers(5,100)
            cv2.line(shade,(int(px),int(py)),(int(px+dx),int(py+dx*.19)),float(rng.uniform(-12,-3)),1)
        cv2.ellipse(shade,(int(width*.8),int(height*.16)),(62,26),15,12,355,-13,2,cv2.LINE_AA)
    shade += 6*field(3,3) + 8*x/width - 7*y/height
    return np.clip(np.asarray(base) + shade[:,:,None],0,255).astype(np.uint8)


def generate(source, out):
    manifest = []
    for fi, family in enumerate(FAMILIES):
        for i, (subset, number) in enumerate(SOURCES):
            stem = f"{number:06d}"
            scene = source / subset
            meta = json.loads((scene/"meta"/(stem+".json")).read_text())
            image = np.asarray(Image.open(scene/"img"/(stem+".jpg")).convert("RGB"))
            labels = np.asarray(Image.open(scene/"inst"/(stem+".png")).convert("RGB"))
            height, width = image.shape[:2]
            seed = 6112940 + 97*fi + i
            bs = texture(family,width,height,seed,i%3)
            if i >= 4:
                small = width//2, height//2
                rgb = cv2.resize(image,small,interpolation=cv2.INTER_AREA)
                idmap = cv2.resize(labels,small,interpolation=cv2.INTER_NEAREST)
                oy, ox = height//4,width//4
                image, labels = np.zeros_like(image), np.zeros_like(labels)
                image[oy:oy+small[1],ox:ox+small[0]] = rgb
                labels[oy:oy+small[1],ox:ox+small[0]] = idmap
            occupied = np.any(labels!=0,axis=2)
            shadow = cv2.GaussianBlur(occupied.astype(np.float32),(0,0),4.5)
            shadow = cv2.warpAffine(shadow,np.float32([[1,0,6],[0,1,8]]),(width,height))
            rgb = np.where(occupied[:,:,None], image, bs*(1-.22*shadow[:,:,None]))
            key = f"guard-{i:02d}"
            dest = out/family
            for k in ["img","inst","meta"]: (dest/k).mkdir(parents=True,exist_ok=True)
            Image.fromarray(rgb.astype(np.uint8)).save(dest/"img"/(key+".jpg"),quality=92)
            Image.fromarray(labels).save(dest/"inst"/(key+".png"))
            meta["guard_subset"] = subset
            meta["guard"] = dict(source=f"{subset}/{stem}", family=family, seed=seed, scale=0.5 if i>=4 else 1)
            # All scoring uses the transformed ID map, not the source-space box metadata.
            (dest/"meta"/(key+".json")).write_text(json.dumps(meta))
            manifest.append({"id":family+"/"+key, **meta["guard"]})
        # One empty surface per material is an explicit negative control.
        seed = 710228 + fi
        key = "empty"
        rgb = texture(family, 768, 640, seed, 1)
        Image.fromarray(rgb).save(dest/"img"/(key+".jpg"), quality=92)
        Image.fromarray(np.zeros_like(rgb)).save(dest/"inst"/(key+".png"))
        meta = {"width":768, "height":640, "instances":[], "guard_subset":"test-spread",
                "guard":{"source":"empty", "family":family,"seed":seed,"scale":1}}
        (dest/"meta"/(key+".json")).write_text(json.dumps(meta))
        manifest.append({"id":family+"/"+key, **meta["guard"]})
    (out/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source",type=Path,default=Path("data/synth"))
    parser.add_argument("--out",type=Path,required=True)
    args=parser.parse_args()
    generate(args.source,args.out)
