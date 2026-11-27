"""Contact sheet for hand-checking real-photo detections.

usage: uv run python eval/handcheck_sheet.py PHOTO RECOGNIZE_JSON OUT_PNG [--n 48] [--seed 0]
Samples N detections whose part is not "other" (seeded), shows each crop enlarged with its
outline and the predicted shape/colour, numbered so a human can tally the results.
"""
import argparse, json, random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
parts = {p["id"]: p for p in json.loads((ROOT / "catalog/parts.json").read_text())["parts"]}
colours = {c["code"]: c for c in json.loads((ROOT / "catalog/colours.json").read_text())["colours"]}

ap = argparse.ArgumentParser()
ap.add_argument("photo"); ap.add_argument("json"); ap.add_argument("out")
ap.add_argument("--confident", action="store_true")
ap.add_argument("--n", type=int, default=48); ap.add_argument("--seed", type=int, default=0)
a = ap.parse_args()
img = Image.open(a.photo).convert("RGB")
res = json.loads(Path(a.json).read_text())
sx = img.width / res["image"]["width"]; sy = img.height / res["image"]["height"]
dets = [d for d in res["detections"] if d["part"] != "other" and (not a.confident or not d["uncertain"])]
random.Random(a.seed).shuffle(dets)
dets = sorted(dets[: a.n], key=lambda d: int(d["id"].lstrip("d")) if d["id"].lstrip("d").isdigit() else 0)
try:
    font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 13)
except OSError:
    font = ImageFont.load_default()
T, cols = 250, 6
rows = max(1, (len(dets) + cols - 1) // cols)
sheet = Image.new("RGB", (cols * T, rows * (T + 34)), "white")
for k, d in enumerate(dets):
    x, y, w, h = d["bbox"]; x, y, w, h = x * sx, y * sy, w * sx, h * sy
    m = max(w, h) * 0.35 + 6
    box = (int(x - m), int(y - m), int(x + w + m), int(y + h + m))
    crop = img.crop(box)
    s = T / max(crop.width, crop.height)
    crop = crop.resize((max(1, int(crop.width * s)), max(1, int(crop.height * s))), Image.LANCZOS)
    dr = ImageDraw.Draw(crop)
    pts = [((px * sx - box[0]) * s, (py * sy - box[1]) * s) for px, py in d["polygon"]]
    if len(pts) > 2:
        dr.line(pts + [pts[0]], fill=(255, 0, 255) if d["uncertain"] else (0, 255, 0), width=2)
    cx, cy = (k % cols) * T, (k // cols) * (T + 34)
    sheet.paste(crop, (cx, cy))
    p = parts.get(d["part"], {}); c = colours.get(d["colour"], {})
    nm = p.get('name_en', d['part']).replace('Brick ', 'Br ').replace('Plate ', 'Pl ').replace('Sloped', 'Slope').replace(' with ', ' w/ ')
    lab = f"#{k+1} {nm}"[:38]
    lab2 = f"{c.get('name_en', d['colour'])}  conf {d['confidence']:.2f}{'  UNSURE' if d['uncertain'] else ''}"
    ImageDraw.Draw(sheet).text((cx + 2, cy + T + 2), lab, fill="black", font=font)
    ImageDraw.Draw(sheet).text((cx + 2, cy + T + 17), lab2, fill="black", font=font)
sheet.save(a.out)
print(f"{len(dets)} detections sampled of {len(res['detections'])} ({sum(1 for d in res['detections'] if d['part']!='other')} non-other) -> {a.out}")
