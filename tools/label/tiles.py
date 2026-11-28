"""Render a photo as overlapping tiles with an absolute-coordinate grid, for hand annotation.

    python tools/label/tiles.py IMG_7620 [--tile 600] [--step 50] [--scale 2]
Writes .tmp/label/<stem>/tile-r<row>c<col>.jpg (coordinates are in the 2048-px image).
"""
from __future__ import annotations
import argparse
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("stem")
    ap.add_argument("--tile", type=int, default=600)
    ap.add_argument("--overlap", type=int, default=100)
    ap.add_argument("--step", type=int, default=50)
    ap.add_argument("--scale", type=float, default=2.0)
    a = ap.parse_args()
    im = Image.open(ROOT / "data/real-home/img2048" / f"{a.stem}.jpg").convert("RGB")
    out = ROOT / ".tmp/label" / a.stem
    out.mkdir(parents=True, exist_ok=True)
    font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 20)
    W, H = im.size
    stride = a.tile - a.overlap
    xs = list(range(0, max(1, W - a.overlap), stride))
    ys = list(range(0, max(1, H - a.overlap), stride))
    for r, y0 in enumerate(ys):
        for c, x0 in enumerate(xs):
            x1, y1 = min(W, x0 + a.tile), min(H, y0 + a.tile)
            t = im.crop((x0, y0, x1, y1)).resize((round((x1 - x0) * a.scale), round((y1 - y0) * a.scale)), Image.LANCZOS)
            d = ImageDraw.Draw(t)
            for gx in range((x0 // a.step + 1) * a.step, x1, a.step):
                px = (gx - x0) * a.scale
                major = gx % (a.step * 2) == 0
                d.line([(px, 0), (px, t.height)], fill=(255, 255, 255) if major else (200, 200, 200), width=1)
                if major:
                    d.text((px + 2, 2), str(gx), fill=(255, 0, 255), font=font, stroke_width=2, stroke_fill="white")
            for gy in range((y0 // a.step + 1) * a.step, y1, a.step):
                py = (gy - y0) * a.scale
                major = gy % (a.step * 2) == 0
                d.line([(0, py), (t.width, py)], fill=(255, 255, 255) if major else (200, 200, 200), width=1)
                if major:
                    d.text((2, py + 2), str(gy), fill=(255, 0, 255), font=font, stroke_width=2, stroke_fill="white")
            t.save(out / f"tile-r{r}c{c}.jpg", quality=85)
            print(f"tile-r{r}c{c}", (x0, y0, x1, y1))


if __name__ == "__main__":
    main()
