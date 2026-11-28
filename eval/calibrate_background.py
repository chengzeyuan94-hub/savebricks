"""Calibrate a SAM-proposal rejection score on a separate, seeded synthetic validation pack.

Foreground proposals use rendered instance masks; background candidates sample crevices
and exposed surfaces, sometimes overlapping a brick. This pack calibrates the threshold.
Reported end-to-end metrics use actual SAM and separate images.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from api.background import estimate_surface, proposal_features
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from eval.tune_pipeline_val import validation_images


def calibration_scenes():
    excluded = validation_images("catalog/classes-23.json", 2500, 8000, 1600, .28)
    for key, held in sorted(excluded.items()):
        val = {s for _, s in held}
        directory = Path("data") / key
        by_family = {}
        for f in sorted((directory / "meta").glob("*.json")):
            if f.stem in val:
                continue
            meta = json.loads(f.read_text())
            fam = meta["background"]["family"]
            by_family.setdefault(fam, []).append(f.stem)
        for family, stems in sorted(by_family.items()):
            order = sorted(stems, key=lambda s: hashlib.sha256(("bg-validation-2/" + key + "/" + s).encode()).digest())
            yield from ((directory, s, family, i < 2) for i, s in enumerate(order[:4]))


def mask_det(mask):
    return {"bbox": list(cv2.boundingRect(mask.view(np.uint8))), "mask": mask}


def pack(directory, stem, rng, training):
    image = Image.open(directory / "img" / (stem + ".jpg")).convert("RGB")
    width = 800 if int(stem) % 2 else 512
    size = tuple(round(x*width/max(image.size)) for x in image.size)
    rgb = np.array(image.resize(size, Image.Resampling.LANCZOS))
    bits = np.asarray(Image.open(directory / "inst" / (stem + ".png")).convert("RGB").resize(size, Image.Resampling.NEAREST), np.uint32)
    labels = bits[..., 0] + 256*bits[..., 1] + 65536*bits[..., 2]
    ground = labels == 0
    ids, counts = np.unique(labels, return_counts=True)
    ids = ids[(ids != 0) & (counts >= 25)]
    rng.shuffle(ids)
    # Include all GT masks in the occupied union, independent of which are scored.
    proposals = []
    clean_rgb = rgb.copy()
    shade = np.median(rgb[ground][::13], axis=0) if ground.any() else np.array([160, 160, 160])
    for num, iid in enumerate(ids):
        mask = labels == iid
        jitter = int(rng.choice([0, 0, 0, 1, 2, -1]))
        noisy = mask.astype(np.uint8)
        if jitter:
            op = cv2.dilate if jitter > 0 else cv2.erode
            noisy = op(noisy, np.ones((3,3),np.uint8), iterations=abs(jitter)).astype(bool)
            if (noisy & mask).sum() < .60*(noisy | mask).sum():
                noisy = mask
        det = mask_det(noisy.astype(bool))
        similar = num % 13 == 0
        if similar:
            # Same-colour plastics keep the rendered highlights, internal shading and studs.
            pixels = clean_rgb[mask].astype(float)
            centred = pixels - np.median(pixels, axis=0)
            rgb[mask] = np.clip(shade + centred, 0, 255).astype(np.uint8)
        proposals.append((det, "brick", similar))
    h, w = ground.shape
    yy, xx = np.where(ground)
    invalid = mixed_count = 0
    # The fit split deliberately samples extra mixed cases near bricks; validation
    # preserves the natural purity mix and has its own scenes and textures.
    target = 60 if training else 36
    while len(proposals) < len(ids) + target and len(xx) and invalid < (600 if training else 250):
        invalid += 1
        i = rng.integers(len(xx))
        x, y = int(xx[i]), int(yy[i])
        mask = np.zeros((h,w), np.uint8)
        axes = tuple(int(v) for v in rng.integers(5, 23, 2))
        cv2.ellipse(mask, (x,y), axes, float(rng.integers(180)), 0, 360, 1, -1)
        # Alternate loose SAM-like boundaries and irregular gaps bounded by neighbouring pieces.
        if invalid % 2:
            near_ground = cv2.dilate(ground.view(np.uint8), np.ones((3,3), np.uint8), iterations=1)
            mask &= near_ground
        mask = mask.view(bool)
        if mask.sum() < 25:
            continue
        share = float(ground[mask].mean())
        if share <= .5:
            continue
        mixed = share < .8
        if training and not mixed and len(proposals)-len(ids)-mixed_count >= 36:
            continue
        proposals.append((mask_det(mask), "surface", mixed))
        mixed_count += int(mixed)
    meta = json.loads((directory / "meta" / (stem + ".json")).read_text())
    camera = meta["camera"]
    original_scale = camera.get("px_per_stud", camera.get("px_per_1x2", 0) / 2)
    return rgb, proposals, original_scale * max(size) / max(image.size)


def metrics(rows, threshold):
    positives = [r for r in rows if r[0] == "brick"]
    camouflage = [r for r in positives if r[1]]
    negatives = [r for r in rows if r[0] == "surface"]
    mixed = [r for r in negatives if r[1]]
    return {"bricks": len(positives), "bricks_rejected": sum(r[2] >= threshold for r in positives),
            "same_colour_bricks": len(camouflage), "same_colour_rejected": sum(r[2] >= threshold for r in camouflage),
            "background": len(negatives), "background_rejected": sum(r[2] >= threshold for r in negatives),
            "mixed_50_to_80pct_background": len(mixed), "mixed_rejected": sum(r[2] >= threshold for r in mixed)}


def choose(records):
    grid = []
    for t in np.arange(.01, 1.011, .01):
        t = round(float(t), 2)
        subsets = {k: metrics(v, t) for k,v in records.items()}
        grid.append({"threshold": t, "subsets": subsets})
    feasible = [row for row in grid if all(m["bricks_rejected"] <= .008*m["bricks"] for m in row["subsets"].values())]
    # Lowest threshold within recall budget maximises background removal. Review uses a
    # separate 4% per-source budget; these proposals remain individually reviewable.
    chosen = feasible[0]
    review = next(row for row in grid if all(m["bricks_rejected"] <= .04*m["bricks"] for m in row["subsets"].values()))
    return chosen, review, grid


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--model", type=Path, required=True)
    args = ap.parse_args()
    records, scenes, stratified = {}, [], {}
    train_x, train_y, hard_negative = [], [], []
    for folder, stem, family, training in calibration_scenes():
        rng = np.random.default_rng(34120 + int(stem))
        rgb, proposals, px_per_stud = pack(folder, stem, rng, training)
        surface = estimate_surface(rgb, [d for d, _, _ in proposals])
        source = folder.parent.name
        rows = records.setdefault(source, [])
        for d, label, similar in proposals:
            f = proposal_features(surface, d)
            if training:
                train_x.append(f)
                train_y.append(label == "surface")
                hard_negative.append(label == "surface" and similar)
            else:
                rows.append((label, similar, f))
                band = "below_12_px_per_stud" if px_per_stud < 12 else "at_least_12_px_per_stud"
                stratified.setdefault((source,band),[]).append(len(rows)-1)
        scenes.append({"source":str(folder), "stem": stem, "surface":family,"px_per_stud":round(px_per_stud,2), "split": "fit" if training else "validation"})
    train_x = np.asarray(train_x)
    train_y = np.asarray(train_y)
    scale = StandardScaler().fit(train_x)
    linear = LogisticRegression(C=.5, max_iter=1000, class_weight="balanced").fit(scale.transform(train_x), train_y)
    coeff = linear.coef_[0] / scale.scale_
    intercept = float(linear.intercept_[0] - scale.mean_.dot(coeff))
    classifiers = [("linear", lambda f: linear.predict_proba(scale.transform(f))[:,1],
                    {"coefficients":coeff.tolist(),"intercept":intercept})]
    for mixed_weight in (1, 3):
        weights = np.where(train_y, (~train_y).sum()/train_y.sum(), 1.) * np.where(hard_negative,mixed_weight,1.)
        ensemble = GradientBoostingClassifier(n_estimators=52,max_depth=3,min_samples_leaf=24,learning_rate=.1,
                                               random_state=381).fit(train_x,train_y,sample_weight=weights)
        prior = ensemble.init_.class_prior_
        trees = []
        for estimator in ensemble.estimators_[:,0]:
            tree = estimator.tree_
            trees.append([[int(tree.feature[n]),round(float(tree.threshold[n]),7),int(tree.children_left[n]),int(tree.children_right[n])]
                          if tree.children_left[n] != -1 else [round(float(tree.value[n,0,0]*ensemble.learning_rate),7)]
                          for n in range(tree.node_count)])
        classifiers.append((f"depth3_mixed_weight_{mixed_weight}", lambda f,m=ensemble:m.predict_proba(f)[:,1],
                            {"trees":trees,"intercept":float(np.log(prior[1]/prior[0]))}))
    minimum_share = .35
    runs = []
    for name,predict,model in classifiers:
        scores = {}
        for source,rows in records.items():
            features = np.array([f for _,_,f in rows])
            probs = np.where(.4*features[:,0]+.6*features[:,1] >= minimum_share,predict(features),0.)
            scores[source] = [(label,similar,float(prob)) for (label,similar,_),prob in zip(rows,probs)]
        chosen, review, grid = choose(scores)
        strata = chosen["subsets"].values()
        rejection = np.mean([m["background_rejected"]/m["background"] for m in strata])
        mixed = np.mean([m["mixed_rejected"]/max(1,m["mixed_50_to_80pct_background"]) for m in strata])
        runs.append((.5*rejection+.5*mixed,name,model,scores,chosen,review,grid))
    _,name,model,records,chosen,review,grid = max(runs,key=lambda r:r[0])
    model.update({"minimum_share":minimum_share,"reject":chosen["threshold"],"review":review["threshold"],"method":name})
    args.model.write_text(json.dumps(model,separators=(",",":"))+"\n")
    report = {"method":"Disjoint synthetic source scenes; GT brick masks plus surface/gap proposals; end-to-end SAM evaluated separately.",
              "selection":"Within 0.8% GT brick loss per renderer, maximize average background rejection across all negatives and the 50-80% surface subset. The review threshold has a separate 4% budget.",
              "model_selection":[{"method":n,"objective":s,"threshold":c["threshold"],"counts":c["subsets"]} for s,n,_,_,c,_,_ in runs],
              "scenes":scenes,"selected":name,"reject":chosen,"review":review,"grid":grid,
              "reject_by_resolution":{k+"/"+band:metrics([records[k][i] for i in indices],chosen["threshold"])
                                       for (k,band),indices in stratified.items()}}
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({"scenes":len(scenes),"reject":chosen,"review":review}),flush=True)


if __name__ == "__main__":
    main()
