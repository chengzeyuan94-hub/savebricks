"""Regression checks for the optional background class of the shape classifier."""
import unittest
from pathlib import Path

import cv2
import numpy as np

from api.nonbrick import NonBrickHead, features


class NonBrickTests(unittest.TestCase):
    def test_absent_or_empty_candidates_are_not_rejected(self):
        head = NonBrickHead.load(Path(__file__).resolve().parents[1])
        image = np.full((40, 50, 3), 96, np.uint8)
        empty = np.zeros(image.shape[:2], bool)
        np.testing.assert_array_equal(head.predict(image, [{}, {"mask": empty}]), [0, 0])
        self.assertEqual(head.predict(image, []).shape, (0,))

    def test_feature_uses_the_offset_candidate_and_its_neighbourhood(self):
        image = np.full((120, 150, 3), 100, np.uint8)
        mask = np.zeros(image.shape[:2], bool)
        mask[45:65, 70:110] = True
        image[mask] = [170, 150, 126]
        cv2.circle(image, (82, 55), 4, (200, 180, 155), 2)
        expected = features(image, mask)
        observed = features(image, mask, (70, 45, 40, 20))
        np.testing.assert_allclose(expected, observed)
        head = NonBrickHead.load(Path(__file__).resolve().parents[1])
        np.testing.assert_allclose(head.predict(image, [{"mask": mask, "bbox": [70,45,40,20]}]),
                                   head.scores(observed[None, :]))
