import io
import os
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np
from PIL import Image

from api.detection_payload import public_detection
from api.foreground_pipeline import classify_foreground
from api.photo_quality import photo_quality, screenshot_metadata


def proposal(key):
    return {"id": key, "bbox": [2, 2, 8, 8], "polygon": [[2, 2], [9, 2], [9, 9]],
            "mask": np.ones((12, 12), bool), "shape": SimpleNamespace(
                part="3022", confidence=.96, uncertain=False, candidates=[{"part": "3022", "score": .91}])}


class ForegroundContract(unittest.TestCase):
    def test_near_surface_cannot_be_accepted_automatically_or_in_old_batch_review(self):
        det = proposal("d2")
        old = public_detection(det)
        det["background_risk"] = True
        review = public_detection(det)
        self.assertTrue(review["uncertain"])
        self.assertEqual(review["candidates"], [])
        self.assertEqual(review["manual_candidates"], old["candidates"])
        self.assertLess(review["confidence"], old["confidence"])
        self.assertEqual(review["part"], old["part"])
        self.assertFalse(old["uncertain"])

    def test_rejected_proposals_leave_before_shape_and_colour(self):
        one, two = proposal("d1"), proposal("d2")
        seg = SimpleNamespace(detections=[one, two], settings={}, crowded=False, elapsed_s=.1)
        seen = []
        def observe(_, dets):
            seen.append([d["id"] for d in dets])
            return {}
        with patch("api.foreground_pipeline.filter_background", return_value=([two], {"rejected": 1})):
            result = classify_foreground(Image.new("RGB", (12, 12)), seg, SimpleNamespace(classify_detections=observe),
                                         SimpleNamespace(analyse=observe), use_gate=True, head=None)
        self.assertEqual(seen, [["d2"], ["d2"]])
        self.assertEqual([d["id"] for d in result["detections"]], ["d2"])
        self.assertEqual(result["image"]["long_side"], 12)

    def test_scene_context_uses_all_proposals_but_only_kept_ids_are_returned(self):
        proposals = [proposal("d1"), proposal("d2")]
        seg = SimpleNamespace(detections=proposals, settings={}, crowded=False, elapsed_s=.1)
        seen = []
        def observe(_, detections):
            seen.append([d["id"] for d in detections])
            return {}
        with patch("api.foreground_pipeline.filter_background", return_value=(proposals[1:], {})):
            result = classify_foreground(Image.new("RGB", (12, 12)), seg, SimpleNamespace(classify_detections=observe),
                                         SimpleNamespace(analyse=observe), use_gate=True, head=None,
                                         original_context=True)
        self.assertEqual(seen, [["d1", "d2"], ["d1", "d2"]])
        self.assertEqual([d["id"] for d in result["detections"]], ["d2"])

    def test_quality_distinguishes_a_closeup_from_small_pieces_and_density(self):
        closeup = photo_quality((1024, 768), [], {"measurement": {"reliable": True, "s0": 40}}, {})
        self.assertEqual(closeup["quality"], "ok")
        tiny = photo_quality((2048, 1365), [], {"scale": {"scale": 8, "votes": 30}}, {"density_per_megapixel": 300})
        self.assertEqual(tiny["pixels_per_stud"], 8)
        self.assertEqual(tiny["quality_reasons"], ["small_studs", "dense_pile"])
        unknown = photo_quality((640, 480), [], {"scale": {"scale": 100, "votes": 1}}, {})
        self.assertIsNone(unknown["pixels_per_stud"])
        self.assertEqual(unknown["quality_reasons"], ["low_resolution"])

    def test_opt_in_http_entry_serves_quality_and_preserves_health_and_errors(self):
        from fastapi.testclient import TestClient
        from api import foreground_service as service
        seg = SimpleNamespace(detections=[], settings={}, elapsed_s=0., crowded=False)
        segmenter = SimpleNamespace(segment=lambda image: seg)
        shape = SimpleNamespace(classify_detections=lambda image, dets: {})
        photo = io.BytesIO()
        Image.new("RGB", (64, 48)).save(photo, format="PNG")
        with (patch.dict(os.environ), patch.object(service.recogniser, "BrickSegmenter", return_value=segmenter),
              patch.object(service.recogniser, "ShapeClassifier", return_value=shape),
              patch.object(service.recogniser, "ColourMatcher"),
              patch.object(service.recogniser, "segmenter", None),
              patch.object(service.recogniser, "shape_classifier", None),
              patch.object(service.recogniser, "colour_matcher", None)):
            os.environ.pop("SAVEBRICK_BACKGROUND_MODE", None)
            with TestClient(service.app) as client:
                self.assertEqual(client.get("/health").json(), {"ok": True})
                self.assertEqual(client.post("/recognize", files={"image": ("x", b"bad")}).status_code, 400)
                response = client.post("/recognize", files={"image": ("photo.png", photo.getvalue(), "image/png")})
                self.assertEqual(response.status_code, 200)
                result = response.json()
                self.assertEqual(result["quality_reasons"], ["low_resolution"])
                self.assertEqual(result["image"]["long_side"], 64)
                self.assertTrue(result["version"].endswith("review-head-colour-review"))

    def test_screenshot_reason_requires_explicit_metadata(self):
        image = Image.new("RGB", (300, 200))
        self.assertFalse(screenshot_metadata(image))
        image.info["Description"] = "Screen Capture"
        self.assertTrue(screenshot_metadata(image))
        with patch.object(image, "getexif", side_effect=SyntaxError("invalid TIFF header")):
            self.assertTrue(screenshot_metadata(image))
            image.info.clear()
            self.assertFalse(screenshot_metadata(image))

    def test_v12_candidate_mode_supports_independent_switches(self):
        from fastapi.testclient import TestClient
        from api import foreground_service as service
        seg = SimpleNamespace(detections=[], settings={"merge_fragments": False}, elapsed_s=0., crowded=False)
        seg_calls = []
        def make_seg(**kw):
            seg_calls.append(kw)
            return SimpleNamespace(segment=lambda image: seg)
        shape_calls = []
        def make_shape(root, **kw):
            shape_calls.append(kw)
            return SimpleNamespace(classify_detections=lambda image, dets: {}, fragment_guard_config={"enabled": True})
        photo = io.BytesIO()
        Image.new("RGB", (64, 48)).save(photo, format="PNG")
        env_patch = {
            "SAVEBRICK_BACKGROUND_MODE": "v12-candidate",
            "SAVEBRICK_V12_WEIGHTS": "weights/recog-v4",
            "SAVEBRICK_V12_MERGE_FRAGMENTS": "0",
            "SAVEBRICK_V12_FRAGMENT_GUARD": "0",
            "SAVEBRICK_V12_BACKGROUND_GATE": "1",
            "SAVEBRICK_V12_NONBRICK_HEAD": "0",
            "SAVEBRICK_V12_COLOUR_REVIEW": "0",
        }
        with (patch.dict(os.environ, env_patch),
              patch.object(service.recogniser, "BrickSegmenter", side_effect=make_seg),
              patch.object(service.recogniser, "ShapeClassifier", side_effect=make_shape),
              patch.object(service.recogniser, "ColourMatcher")):
            with TestClient(service.app) as client:
                res = client.post("/recognize", files={"image": ("photo.png", photo.getvalue(), "image/png")})
                self.assertEqual(res.status_code, 200)
                body = res.json()
                self.assertTrue(body["version"].endswith("v12-candidate"))
                self.assertEqual(body["policy"], {
                    "merge_fragments": False,
                    "fragment_guard": False,
                    "background_gate": True,
                    "nonbrick_head": False,
                    "colour_review": False,
                })
        self.assertEqual(seg_calls, [{"merge_fragments": False}])
        self.assertEqual(shape_calls, [{"weights": "weights/recog-v4"}])
