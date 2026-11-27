"""Generate segmentation overlays and measured stats for the three real photos."""

from pathlib import Path
import json
import sys

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from api.segment import BrickSegmenter, save_overlay

PHOTOS = [
    ("01", Path("photos/real/01_spread_on_towel.jpg")),
    ("02", Path("photos/real/02_dense_heap_closeup.jpg")),
    ("03", Path("photos/real/03_bin_with_baseplates.jpg")),
]


def main() -> None:
    segmenter = BrickSegmenter()
    for key, path in PHOTOS:
        image = Image.open(path).convert("RGB")
        result = segmenter.segment(image)
        overlay = Path(f"evidence/real/seg-{key}.png")
        stats_path = Path(f"evidence/real/seg-{key}-stats.json")
        save_overlay(image, result.detections, overlay)
        stats = {
            "image": str(path),
            "raw_count": result.raw_count,
            "filtered_count": result.filtered_count,
            "merged_count": result.merged_count,
            "final_count": result.final_count,
            "elapsed_s": result.elapsed_s,
            "crowded": result.crowded,
            "settings": result.settings,
            "detections": [
                {
                    "id": d["id"],
                    "bbox": d["bbox"],
                    "area": d["area"],
                    "mask_score": round(d["mask_score"], 4),
                    "feature": d.get("feature", {}),
                }
                for d in result.detections
            ],
            "overlay": str(overlay),
        }
        stats_path.write_text(json.dumps(stats, indent=2), encoding="utf-8")
        print(key, json.dumps({k: stats[k] for k in ["raw_count", "filtered_count", "merged_count", "final_count", "elapsed_s", "crowded"]}), flush=True)


if __name__ == "__main__":
    main()
