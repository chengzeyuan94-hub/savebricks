"""FastAPI recognition service for 拼啥."""

from __future__ import annotations

import asyncio
import io
import os
import time
from contextlib import asynccontextmanager
from typing import Any

import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, UnidentifiedImageError

from api.colour import ColourMatcher
from api.segment import BrickSegmenter, VERSION
from api.shape import ShapeClassifier

segmenter: BrickSegmenter | None = None
colour_matcher: ColourMatcher | None = None
shape_classifier: ShapeClassifier | None = None
shape_load_error: str | None = None
recognize_lock = asyncio.Lock()


@asynccontextmanager
async def lifespan(app: FastAPI):
    global segmenter, colour_matcher, shape_classifier, shape_load_error
    colour_matcher = ColourMatcher(".")
    # Loaded once here, not per request. The first inference is still a warmup on MPS.
    segmenter = BrickSegmenter()
    try:
        # Optional: SAVEBRICK_SHAPE_WEIGHTS=weights/shape-pipethr selects another shape head
        # (e.g. the 23-class v2 head); default stays api/artifacts.
        shape_weights = os.environ.get("SAVEBRICK_SHAPE_WEIGHTS")
        shape_classifier = ShapeClassifier(".", weights=shape_weights) if shape_weights else ShapeClassifier(".")
    except Exception as exc:
        shape_load_error = str(exc)
        shape_classifier = None
    yield


app = FastAPI(title="拼啥 recognition API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5273", "http://127.0.0.1:5273",
        *(origin.strip() for origin in os.getenv("SAVEBRICK_LAN_ORIGINS", "").split(",") if origin.strip()),
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, bool]:
    return {"ok": True}


def public_detection(det: dict[str, Any]) -> dict[str, Any]:
    colour_candidates = det.get("colour_candidates") or []
    colour_score = float(colour_candidates[0]["score"]) if colour_candidates else 0.0
    shape = det.get("shape")
    if shape is not None:
        part = str(shape.part)
        candidates = shape.candidates[:5]
        confidence = float(shape.confidence)
        uncertain = bool(shape.uncertain)
    else:
        part = "other"
        candidates = []
        confidence = min(0.49, float(det.get("mask_score", 0.0)) * colour_score)
        uncertain = True
    # Colour does not decide usability or reject a part. Unreliable colour
    # evidence lowers confidence, but uncertainty is decided by shape evidence.
    very_close_colour = bool(det.get("colour_very_close"))
    if det.get("colour_close_call"):
        confidence *= 0.82
    if very_close_colour:
        confidence *= 0.88
    if det.get("colour_far"):
        confidence *= 0.75
    return {
        "id": det["id"],
        "bbox": det["bbox"],
        "polygon": det["polygon"],
        "part": part,
        "colour": int(det.get("colour", 71)),
        "colour_candidates": colour_candidates,
        "candidates": candidates,
        "confidence": round(float(max(0.0, min(1.0, confidence))), 3),
        "uncertain": bool(uncertain),
    }


@app.post("/recognize")
async def recognize(image: UploadFile = File(...)) -> dict[str, Any]:
    if segmenter is None or colour_matcher is None:
        raise HTTPException(status_code=503, detail="recogniser is still loading")
    data = await image.read()
    if not data:
        raise HTTPException(status_code=400, detail="empty image")
    try:
        pil = Image.open(io.BytesIO(data)).convert("RGB")
    except (UnidentifiedImageError, OSError) as exc:
        raise HTTPException(status_code=400, detail="unsupported image") from exc

    total_start = time.perf_counter()
    async with recognize_lock:
        seg_result = segmenter.segment(pil)
        classify_start = time.perf_counter()
        if shape_classifier is not None:
            shape_classifier.classify_detections(pil, seg_result.detections)
        colour_matcher.analyse(pil, seg_result.detections)
        classify_s = time.perf_counter() - classify_start
    detections = [public_detection(det) for det in seg_result.detections]
    total_s = time.perf_counter() - total_start
    return {
        "image": {"width": int(pil.width), "height": int(pil.height)},
        "detections": detections,
        "crowded": bool(seg_result.crowded),
        "timings": {
            "segment_s": round(float(seg_result.elapsed_s), 3),
            "classify_s": round(float(classify_s), 3),
            "total_s": round(float(total_s), 3),
        },
        "version": VERSION,
    }
