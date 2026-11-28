"""Small, local invariants for the pre-classification gate (no SAM or shape weights needed)."""
import unittest

import cv2
import numpy as np

from api.background import filter_background


def proposal(width, height, x, y, w, h):
    mask = np.zeros((height, width), bool)
    mask[y:y+h, x:x+w] = True
    return {"bbox": [x, y, w, h], "mask": mask}


class SurfaceGateTests(unittest.TestCase):
    def test_empty_proposals(self):
        kept, info = filter_background(np.zeros((8,8,3), np.uint8), [])
        self.assertEqual(kept, [])
        self.assertEqual(info["rejected"], 0)

    def test_scene_colour_is_learned(self):
        for colour in ([61,99,115],[226,226,223],[184,167,143]):
            image = np.full((96,160,3), colour, np.uint8)
            blank = proposal(160,96,10,10,24,22)
            part = proposal(160,96,70,38,29,18)
            image[part["mask"]] = [200,25,40]
            cv2.circle(image,(77,46),3,(239,65,72),-1)
            cv2.circle(image,(89,46),3,(239,65,72),-1)
            kept, info = filter_background(image,[blank,part])
            self.assertEqual(len(kept),1)
            self.assertIs(kept[0],part)
            self.assertFalse(part["background_risk"])
            self.assertEqual(info["rejected"],1)


if __name__ == "__main__":
    unittest.main()
