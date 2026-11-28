"""Numbered overview + crop contact sheets from a prediction file, for hand labelling.

    python tools/label/sheet.py evidence/real-home/pred/IMG_7620-proto-2048.json
Writes .tmp/label/<stem>/overview.jpg and sheet-<k>.jpg (crops padded 25%, id in the corner).
"""
from __future__ import annotations
import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
FONT = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"


def main() -> None:
    pred = json.loads(Path(sys.argv[1]).read_text())
    stem = Path(pred["image"]).stem
    im = Image.open(ROOT / "data/real-home/img2048" / pred["image"]).convert("RGB")
    out = ROOT / ".tmp/label" / stem
    out.mkdir(parents=True, exist_ok=True)
    dets = pred["detections"]
    ov = im.copy()
    d = ImageDraw.Draw(ov)
    f = ImageFont.truetype(FONT, 22)
    for i, det in enumerate(dets):
        x, y, w, h = det["bbox"]
        d.rectangle([x, y, x + w, y + h], outline=(255, 0, 255), width=2)
        d.text((x + 2, y + 2), str(i), fill=(255, 255, 255), font=f, stroke_width=3, stroke_fill=(0, 0, 0))
    ov.save(out / "overview.jpg", quality=88)
    cell, cols, rows = 260, 5, 4
    fs = ImageFont.truetype(FONT, 20)
    for k in range(0, len(dets), cols * rows):
        sheet = Image.new("RGB", (cols * cell, rows * cell), (40, 40, 40))
        sd = ImageDraw.Draw(sheet)
        for j, det in enumerate(dets[k:k + cols * rows]):
            i = k + j
            x, y, w, h = det["bbox"]
            p = int(0.25 * max(w, h)) + 8
            crop = im.crop((max(0, x - p), max(0, y - p), min(im.width, x + w + p), min(im.height, y + h + p)))
            cd = ImageDraw.Draw(crop)
            cd.rectangle([x - max(0, x - p), y - max(0, y - p), x - max(0, x - p) + w, y - max(0, y - p) + h], outline=(255, 0, 255), width=2)
            crop.thumbnail((cell - 6, cell - 30))
            cx, cy = (j % cols) * cell, (j // cols) * cell
            sheet.paste(crop, (cx + 3, cy + 26))
            sd.text((cx + 4, cy + 2), f"#{i} {det['raw_part']}/{det['colour']}{'?' if det['uncertain'] else ''}", fill=(255, 255, 0), font=fs)
        sheet.save(out / f"sheet-{k // (cols * rows)}.jpg", quality=88)
    print(out, len(dets))


if __name__ == "__main__":
    main()
