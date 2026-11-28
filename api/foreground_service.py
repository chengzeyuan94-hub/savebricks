"""Opt-in recognition service for the validated foreground policy and capture-quality fields."""

from __future__ import annotations

import io
import os
import time
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from PIL import Image, UnidentifiedImageError

from api import server as recogniser
from api.foreground_pipeline import classify_foreground, policy_options
from api.photo_quality import screenshot_metadata
from api.segment import VERSION


@asynccontextmanager
async def lifespan(app: FastAPI):
    mode = os.getenv("SAVEBRICK_BACKGROUND_MODE", "review-head-colour-review")
    app.state.foreground_mode = mode
    app.state.foreground_options = policy_options(mode)
    async with recogniser.lifespan(app):
        yield


app = FastAPI(title=recogniser.app.title, lifespan=lifespan, middleware=list(recogniser.app.user_middleware))
app.add_api_route("/health", recogniser.health, methods=["GET"])


@app.post("/recognize")
async def recognize(request: Request, image: UploadFile = File(...)) -> dict[str, Any]:
    if recogniser.segmenter is None or recogniser.colour_matcher is None:
        raise HTTPException(status_code=503, detail="recogniser is still loading")
    data = await image.read()
    if not data:
        raise HTTPException(status_code=400, detail="empty image")
    try:
        with Image.open(io.BytesIO(data)) as source:
            screenshot = screenshot_metadata(source)
            photo = source.convert("RGB")
    except (UnidentifiedImageError, OSError) as exc:
        raise HTTPException(status_code=400, detail="unsupported image") from exc

    start = time.perf_counter()
    async with recogniser.recognize_lock:
        seg = recogniser.segmenter.segment(photo)
        response = classify_foreground(photo, seg, recogniser.shape_classifier, recogniser.colour_matcher,
                                       **request.app.state.foreground_options, screenshot=screenshot)
    response["timings"]["total_s"] = round(time.perf_counter() - start, 3)
    response["version"] = VERSION + "+foreground-v1-" + request.app.state.foreground_mode
    return response
