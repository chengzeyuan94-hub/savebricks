"""Route uncertain, otherwise batch-eligible near-surface guesses to individual review."""
from __future__ import annotations

from functools import lru_cache
import json
from pathlib import Path

import cv2
import numpy as np

from api.colour import load_catalogue


@lru_cache(maxsize=1)
def _palette():
    colours = load_catalogue(Path(__file__).resolve().parents[1])
    return {k: cv2.cvtColor(np.uint8([[v]]), cv2.COLOR_RGB2YCrCb)[0, 0].astype(float)
            for k, v in colours.items()}


@lru_cache(maxsize=1)
def _settings():
    return json.loads(Path(__file__).with_name("colour-review-calibration.json").read_text())


def batch_candidate(d):
    shape = d.get("shape")
    if d.get("background_risk") or shape is None or not shape.uncertain or not shape.candidates:
        return False
    first = shape.candidates[0]
    return first.get("part") not in (None, "", "other", "not-a-brick") and first.get("score", 0) >= .05


def _dominant(pixels):
    if len(pixels) < 16:
        return None
    pixels = pixels[::max(1, len(pixels) // 6000)]
    q = pixels.astype(np.int32) // [32, 16, 16]
    bins = q @ [256, 16, 1]
    counts = np.bincount(bins, minlength=2048)
    i = counts.argmax()
    if counts[i] < max(5, .035*len(pixels)):
        return None
    return np.median(pixels[bins == i], axis=0)


def colour_context(image, proposals):
    rgb = np.asarray(image)
    ycc = cv2.cvtColor(rgb, cv2.COLOR_RGB2YCrCb)
    h, w = rgb.shape[:2]
    step = max(1, round(max(h,w)/360))
    view = ycc[::step,::step]
    exposed = np.ones(view.shape[:2], bool)
    # Boxes include contour edges and any tiny shadow immediately beside a piece.
    for d in proposals:
        x,y,bw,bh = d["bbox"]
        exposed[max(0,y//step):(y+bh+step-1)//step,max(0,x//step):(x+bw+step-1)//step] = False
    luma = ycc[...,0].astype(np.float32)
    residual = np.abs(luma - cv2.GaussianBlur(luma, (0,0), 1.6))
    return ycc, residual, step, exposed, _dominant(view[exposed])


def _visible(d):
    x,y,w,h = d["bbox"]
    p = d.get("polygon")
    if p is not None and len(p) >= 3:
        mask = np.zeros((h,w), np.uint8)
        cv2.fillPoly(mask, [np.asarray(p,np.int32)-[x,y]], 1)
    else:
        sub = d["mask"][y:y+h,x:x+w].astype(np.uint8)
        contours,_ = cv2.findContours(sub, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        mask = np.zeros_like(sub)
        if contours:
            cv2.drawContours(mask,[max(contours,key=cv2.contourArea)], -1, 1, cv2.FILLED)
    return mask


def review_features(context, d):
    ycc, residual, step, exposed, glob = context
    x,y,w,h = d["bbox"]
    sx,sy = max(0,(x-w)//step),max(0,(y-h)//step)
    ex,ey = min(exposed.shape[1],(x+2*w+step-1)//step),min(exposed.shape[0],(y+2*h+step-1)//step)
    region = np.s_[sy:ey,sx:ex]
    local = _dominant(ycc[::step,::step][region][exposed[region]])
    refs = [r for r in (local, glob) if r is not None]
    if not refs or w < 2 or h < 2:
        return None
    mask = _visible(d)
    if mask.sum() < 8:
        return None
    selector = mask.astype(bool)
    pixels = ycc[y:y+h,x:x+w][selector].astype(float)
    # Distance one is the pre-specified web tolerance; calibration scales it.
    def distances(colours):
        result = np.full(len(colours), np.inf)
        for r in refs:
            delta = colours-r
            distance = np.maximum(abs(delta[:,0])/48, np.linalg.norm(delta[:,1:],axis=1)/24)
            np.minimum(distance,result,out=result)
        return result
    colour = _palette().get(d.get("colour"))
    predicted = float(distances(colour[None,:])[0]) if colour is not None else 99.
    raw = distances(pixels)
    inner = cv2.erode(mask, np.ones((3,3),np.uint8), borderType=cv2.BORDER_CONSTANT,borderValue=0).astype(bool)
    if inner.sum()<8:
        inner = selector
    # Surface weave and grain can have their own relief. Measure excess above exposed local texture.
    patch = residual[::step,::step][region][exposed[region]]
    texture = np.percentile(patch,85) if len(patch)>=20 else 3.
    relief = residual[y:y+h,x:x+w][inner]
    relief_share = float((relief > max(6., 1.8*texture)).mean())
    # A lit side or specular ridge that runs along a tile can establish its own silhouette.
    # Count a contrasting rim only if it extends across multiple quadrants of the boundary.
    rim = selector & ~inner
    rim_pixels = ycc[y:y+h,x:x+w][rim].astype(float)
    ry,rx = np.nonzero(rim)
    groups = (ry*2>=h).astype(int)*2 + (rx*2>=w)
    contrast = distances(rim_pixels) if len(rim_pixels) else np.empty(0)
    rim_support = sorted([float(np.mean(contrast[groups==i] > .85)) if np.count_nonzero(groups==i)>=3 else 0. for i in range(4)])[1]
    # Retain physical evidence even on coarse-textured backing. Strong relief and a
    # colour/luma boundary that wraps around the piece complement the catalogue match.
    gray = ycc[...,0]
    xa,ya,xb,yb = max(0,x-3),max(0,y-3),min(gray.shape[1],x+w+3),min(gray.shape[0],y+h+3)
    local_mask = np.zeros((yb-ya,xb-xa),np.uint8)
    local_mask[y-ya:y+h-ya,x-xa:x+w-xa] = mask
    crop = gray[ya:yb,xa:xb].astype(np.float32)
    # Derivative normal to the proposed contour, parallel to the direction in which
    # the binary silhouette changes. Grain tangential to the outline carries less weight.
    mx = cv2.Sobel(local_mask,cv2.CV_32F,1,0,ksize=3)
    my = cv2.Sobel(local_mask,cv2.CV_32F,0,1,ksize=3)
    gx = cv2.Sobel(crop,cv2.CV_32F,1,0,ksize=3)
    gy = cv2.Sobel(crop,cv2.CV_32F,0,1,ksize=3)
    directed = np.abs(mx*gx + my*gy) / np.maximum(1,4*np.hypot(mx,my))
    by,bx = np.nonzero((np.hypot(mx,my)>1) & local_mask.astype(bool))
    sectors = ((by+ya-y)*2>=h).astype(int)*2 + ((bx+xa-x)*2>=w)
    bends = directed[by,bx] > max(6., texture)
    border = sorted([float(bends[sectors==i].mean()) if (sectors==i).sum()>=3 else 0. for i in range(4)])[1]
    return (predicted,float(np.median(raw)),relief_share,rim_support,float((relief>6).mean()),border)


def needs_review(f, cfg):
    if f is None:
        return False
    predicted,median,relief,rim,absolute,outline = f
    # A matching catalogue swatch still requires some support from actual pixels.
    near = median <= cfg["distance"] or (predicted<=cfg["catalogue"] and median<=cfg["catalogue_pixels"])
    return (near and relief<=cfg["relief"] and rim<=cfg["rim"]
            and absolute<=cfg["absolute"] and outline<=cfg["outline"])


def flag_colour_review(image, original_proposals, classified_kept):
    eligible = [d for d in classified_kept if batch_candidate(d)]
    flags = 0
    if eligible:
        context = colour_context(image, original_proposals)
        for d in eligible:
            if needs_review(review_features(context,d), _settings()):
                d["background_risk"] = True
                flags += 1
    return classified_kept, {"batch_candidates":len(eligible),"extra_individual_review":flags}
