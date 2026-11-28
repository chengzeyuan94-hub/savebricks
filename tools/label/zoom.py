"""Zoom tiles from the full-res photo with a grid in 2048-px coordinates and proposal boxes.

    python tools/label/zoom.py IMG_7620 [--pred evidence/real-home/pred/IMG_7620-proto-2048.json] [--box x0 y0 x1 y1]
Writes .tmp/label/<stem>/zoom-<x0>-<y0>.jpg. Grid: major 100, minor 50 (2048-px coordinates).
"""
from __future__ import annotations
import argparse
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
FONT = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"


def render(full: Image.Image, scale: float, box: tuple[int, int, int, int], dets: list, out: Path, px: int = 1300, core: tuple[int, int, int, int] | None = None) -> None:
    x0, y0, x1, y1 = box
    crop = full.crop((int(x0 * scale), int(y0 * scale), int(x1 * scale), int(y1 * scale)))
    k = px / max(crop.size)
    crop = crop.resize((int(crop.width * k), int(crop.height * k)), Image.LANCZOS)
    d = ImageDraw.Draw(crop, "RGBA")
    f = ImageFont.truetype(FONT, 18)
    z = crop.width / (x1 - x0)
    for g in range((x0 // 50) * 50, x1 + 1, 50):
        X = (g - x0) * z
        d.line([(X, 0), (X, crop.height)], fill=(255, 255, 255, 110 if g % 100 == 0 else 45), width=1)
        if g % 100 == 0:
            d.text((X + 2, 2), str(g), fill=(255, 255, 0), font=f, stroke_width=2, stroke_fill=(0, 0, 0))
    for g in range((y0 // 50) * 50, y1 + 1, 50):
        Y = (g - y0) * z
        d.line([(0, Y), (crop.width, Y)], fill=(255, 255, 255, 110 if g % 100 == 0 else 45), width=1)
        if g % 100 == 0:
            d.text((2, Y + 2), str(g), fill=(255, 255, 0), font=f, stroke_width=2, stroke_fill=(0, 0, 0))
    for i, det in enumerate(dets):
        bx, by, bw, bh = det["bbox"]
        if bx + bw < x0 or bx > x1 or by + bh < y0 or by > y1:
            continue
        r = [(bx - x0) * z, (by - y0) * z, (bx + bw - x0) * z, (by + bh - y0) * z]
        d.rectangle(r, outline=(255, 0, 255, 150), width=1)
        d.text((r[0] + 3, r[1] + 3), str(i), fill=(255, 120, 255), font=f, stroke_width=2, stroke_fill=(0, 0, 0))
    if core:
        cx0, cy0, cx1, cy1 = core
        d.rectangle([(cx0 - x0) * z, (cy0 - y0) * z, (cx1 - x0) * z, (cy1 - y0) * z], outline=(0, 255, 255, 230), width=3)
    crop.save(out, quality=90)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("stem")
    ap.add_argument("--pred")
    ap.add_argument("--box", type=int, nargs=4)
    ap.add_argument("--tile", type=int, default=560)
    ap.add_argument("--core", type=int, nargs=4, help="cyan count-region; parts are counted when their centre is inside")
    ap.add_argument("--margin", type=int, default=50)
    a = ap.parse_args()
    small = Image.open(ROOT / "data/real-home/img2048" / f"{a.stem}.jpg")
    full = Image.open(ROOT / "data/real-home/img" / f"{a.stem}.jpg").convert("RGB")
    scale = full.width / small.width
    dets = json.loads(Path(a.pred).read_text())["detections"] if a.pred else []
    out = ROOT / ".tmp/label" / a.stem
    out.mkdir(parents=True, exist_ok=True)
    if a.core:
        m = a.margin
        c = a.core
        boxes = [(max(0, c[0] - m), max(0, c[1] - m), min(small.width, c[2] + m), min(small.height, c[3] + m))]
        render(full, scale, boxes[0], dets, out / f"core-{c[0]}-{c[1]}.jpg", core=tuple(c))
        print(out / f"core-{c[0]}-{c[1]}.jpg")
        return
    boxes = [tuple(a.box)] if a.box else [
        (x, y, min(small.width, x + a.tile), min(small.height, y + a.tile))
        for y in range(0, small.height - 60, a.tile - 60) for x in range(0, small.width - 60, a.tile - 60)
    ]
    for b in boxes:
        render(full, scale, b, dets, out / f"zoom-{b[0]}-{b[1]}.jpg")
        print(out / f"zoom-{b[0]}-{b[1]}.jpg")


if __name__ == "__main__":
    main()
