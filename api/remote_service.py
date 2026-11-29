"""Task API for remote clients (the StepX gateway) in front of the home recogniser.

The phone-facing recogniser (`api.server:app`, port 8273) keeps its synchronous `/recognize`.
This service adds what a client on the internet needs:

* `Authorization: Bearer <SAVEBRICK_REMOTE_TOKEN>` on every task call;
* asynchronous tasks (`POST /v1/tasks`, `GET /v1/tasks/{id}`), so a two-minute recognition
  never has to survive one long HTTP request through a tunnel;
* one worker in photo order, with the queue position reported to waiting clients;
* the same photo (SHA-256 of its bytes) answers with its existing task instead of running twice.

It forwards each photo to the recogniser at `SAVEBRICK_RECOGNIZER_URL` (default 8273), so the
models are loaded once. Run from the repository root:

    SAVEBRICK_REMOTE_TOKEN=... uv run --frozen uvicorn api.remote_service:app --host 127.0.0.1 --port 8274
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import threading
import time
import urllib.error
import urllib.request
import uuid
from collections import OrderedDict
from typing import Any, Callable

from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile

MAX_BYTES = 12 * 1024 * 1024
KEEP_S = 30 * 60
MAX_TASKS = 200
VERSION = "savebrick-remote-1"


def _post_photo(url: str, data: bytes, timeout: float) -> dict[str, Any]:
    boundary = "savebrick-" + uuid.uuid4().hex
    body = b"".join([
        f"--{boundary}\r\n".encode(),
        b'Content-Disposition: form-data; name="image"; filename="photo.jpg"\r\n',
        b"Content-Type: image/jpeg\r\n\r\n", data, b"\r\n",
        f"--{boundary}--\r\n".encode(),
    ])
    req = urllib.request.Request(url.rstrip("/") + "/recognize", data=body, method="POST",
                                 headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read())
    except urllib.error.HTTPError as exc:
        raise RecognizerError("bad_image" if exc.code == 400 else "upstream", exc.code) from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise RecognizerError("local_offline", None) from exc


def _health(url: str, timeout: float = 2.0) -> bool:
    try:
        with urllib.request.urlopen(url.rstrip("/") + "/health", timeout=timeout) as resp:
            return bool(json.loads(resp.read()).get("ok"))
    except (urllib.error.URLError, TimeoutError, OSError, ValueError):
        return False


class RecognizerError(Exception):
    def __init__(self, code: str, status: int | None):
        super().__init__(code)
        self.code, self.status = code, status


MESSAGES = {
    "bad_image": "这张照片打不开，换一张试试",
    "upstream": "家里的识别电脑出错了，请再试一次",
    "local_offline": "家里的识别电脑没有响应，请确认电脑开着",
}


class TaskQueue:
    """In-memory tasks, recognised one at a time in submission order."""

    def __init__(self, recognise: Callable[[bytes], dict[str, Any]], keep_s: float = KEEP_S):
        self._recognise = recognise
        self._keep_s = keep_s
        self._tasks: OrderedDict[str, dict[str, Any]] = OrderedDict()
        self._by_hash: dict[str, str] = {}
        self._order: list[str] = []
        self._lock = threading.Lock()
        self._wake = threading.Condition(self._lock)
        self._durations: list[float] = []
        threading.Thread(target=self._work, daemon=True, name="remote-recognition").start()

    def submit(self, data: bytes) -> tuple[dict[str, Any], bool]:
        digest = hashlib.sha256(data).hexdigest()
        with self._lock:
            self._expire()
            known = self._by_hash.get(digest)
            if known and known in self._tasks and self._tasks[known]["status"] != "failed":
                return self._public(self._tasks[known]), True
            task_id = secrets.token_urlsafe(12)
            self._tasks[task_id] = {"task_id": task_id, "sha256": digest, "status": "queued", "data": data,
                                    "created": time.time(), "started": None, "finished": None}
            self._by_hash[digest] = task_id
            self._order.append(task_id)
            while len(self._tasks) > MAX_TASKS:
                old_id, old = self._tasks.popitem(last=False)
                self._by_hash.pop(old["sha256"], None)
                if old_id in self._order:
                    self._order.remove(old_id)
            self._wake.notify()
            return self._public(self._tasks[task_id]), False

    def get(self, task_id: str) -> dict[str, Any] | None:
        with self._lock:
            self._expire()
            task = self._tasks.get(task_id)
            return self._public(task) if task else None

    def stats(self) -> dict[str, int]:
        with self._lock:
            running = sum(1 for t in self._tasks.values() if t["status"] == "recognizing")
            return {"queued": len(self._order), "running": running}

    def _typical_s(self) -> float:
        return sorted(self._durations)[len(self._durations) // 2] if self._durations else 60.0

    def _public(self, task: dict[str, Any]) -> dict[str, Any]:
        out: dict[str, Any] = {"task_id": task["task_id"], "status": task["status"], "backend": "local"}
        typical = self._typical_s()
        if task["status"] == "queued":
            ahead = self._order.index(task["task_id"]) if task["task_id"] in self._order else 0
            running = any(t["status"] == "recognizing" for t in self._tasks.values())
            out["queue_ahead"] = ahead + (1 if running else 0)
            out["eta_s"] = round(typical * (out["queue_ahead"] + 1))
        elif task["status"] == "recognizing":
            out["queue_ahead"] = 0
            out["eta_s"] = max(5, round(typical - (time.time() - task["started"])))
        elif task["status"] == "done":
            out["recognition"] = task["recognition"]
        elif task["status"] == "failed":
            out["code"] = task["code"]
            out["error"] = MESSAGES.get(task["code"], MESSAGES["upstream"])
        return out

    def _expire(self) -> None:
        cutoff = time.time() - self._keep_s
        for task_id in [k for k, t in self._tasks.items() if t["finished"] and t["finished"] < cutoff]:
            task = self._tasks.pop(task_id)
            self._by_hash.pop(task["sha256"], None)

    def _work(self) -> None:
        while True:
            with self._lock:
                while not self._order:
                    self._wake.wait()
                task = self._tasks[self._order.pop(0)]
                task["status"], task["started"] = "recognizing", time.time()
                data = task.pop("data")
            try:
                result, code = self._recognise(data), None
            except RecognizerError as exc:
                result, code = None, exc.code
            except Exception:  # noqa: BLE001 - one bad photo must not stop the worker
                result, code = None, "upstream"
            with self._lock:
                task["finished"] = time.time()
                if result is not None:
                    task["status"], task["recognition"] = "done", result
                    self._durations = (self._durations + [task["finished"] - task["started"]])[-20:]
                else:
                    task["status"], task["code"] = "failed", code


def create_app(token: str | None = None, recognizer_url: str | None = None,
               recognise: Callable[[bytes], dict[str, Any]] | None = None,
               health: Callable[[], bool] | None = None) -> FastAPI:
    token = token if token is not None else os.getenv("SAVEBRICK_REMOTE_TOKEN", "")
    recognizer_url = recognizer_url or os.getenv("SAVEBRICK_RECOGNIZER_URL", "http://127.0.0.1:8273")
    if len(token) < 24:
        raise RuntimeError("Set SAVEBRICK_REMOTE_TOKEN to a random string of at least 24 characters")
    queue = TaskQueue(recognise or (lambda data: _post_photo(recognizer_url, data, timeout=600)))
    is_up = health or (lambda: _health(recognizer_url))
    app = FastAPI(title="Save Brick remote recognition", docs_url=None, redoc_url=None, openapi_url=None)

    def authorise(authorization: str | None) -> None:
        given = (authorization or "").removeprefix("Bearer ").strip()
        if not given or not hmac.compare_digest(given.encode(), token.encode()):
            raise HTTPException(status_code=401, detail="unauthorised")

    @app.get("/v1/health")
    def v1_health() -> dict[str, Any]:
        warm = is_up()
        return {"ok": True, "backend": "local", "version": VERSION, "warm": warm, "queue": queue.stats()}

    @app.post("/v1/tasks")
    async def create_task(image: UploadFile = File(...), width: int | None = Form(None),
                          height: int | None = Form(None),
                          authorization: str | None = Header(None)) -> dict[str, Any]:
        authorise(authorization)
        data = await image.read(MAX_BYTES + 1)
        if not data:
            raise HTTPException(status_code=400, detail={"code": "bad_image", "error": MESSAGES["bad_image"]})
        if len(data) > MAX_BYTES:
            raise HTTPException(status_code=413, detail={"code": "too_large", "error": "照片太大了（超过 12 MB）"})
        task, cached = queue.submit(data)
        return {**task, "cached": cached}

    @app.get("/v1/tasks/{task_id}")
    def read_task(task_id: str, authorization: str | None = Header(None)) -> dict[str, Any]:
        authorise(authorization)
        task = queue.get(task_id)
        if task is None:
            raise HTTPException(status_code=404, detail={"code": "expired", "error": "识别记录已过期，请重新拍一张"})
        return task

    return app


def _lazy_app() -> FastAPI:
    return create_app()


app = _lazy_app() if os.getenv("SAVEBRICK_REMOTE_TOKEN") else None
