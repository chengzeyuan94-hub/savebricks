from types import SimpleNamespace
import unittest

import numpy as np
from PIL import Image

from api.colour_review import flag_colour_review


class ColourReviewTest(unittest.TestCase):
    def test_batch_review_flag_is_additive(self):
        rgb = np.full((100, 180, 3), (168, 162, 151), dtype=np.uint8)
        rows = []
        for i, (uncertain, part, score, risk) in enumerate([
            (True, "3031", .051, False),
            (False, "3031", .99, False),
            (True, "other", .9, False),
            (True, "3031", .049, False),
            (True, "3031", .8, True),
        ]):
            x, y, w, h = 10 + i * 30, 40, 10, 10
            mask = np.zeros(rgb.shape[:2], bool)
            mask[y:y+h, x:x+w] = True
            rows.append({
                "id": str(i), "bbox": [x,y,w,h], "mask": mask,
                "polygon": [[x,y],[x+w-1,y],[x+w-1,y+h-1],[x,y+h-1]],
                "colour": 71, "background_risk": risk,
                "shape": SimpleNamespace(uncertain=uncertain,candidates=[{"part":part,"score":score}]),
            })
        result, info = flag_colour_review(Image.fromarray(rgb), rows, rows)
        assert result is rows
        assert [d["id"] for d in result] == ["0", "1", "2", "3", "4"]
        assert [d["background_risk"] for d in result] == [True, False, False, False, True]
        assert info == {"batch_candidates": 1, "extra_individual_review": 1}
        assert flag_colour_review(Image.fromarray(rgb), rows, rows)[1]["extra_individual_review"] == 0


if __name__ == "__main__":
    unittest.main()
