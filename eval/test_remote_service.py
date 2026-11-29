import threading
import time
import unittest

from fastapi.testclient import TestClient

from api.remote_service import RecognizerError, create_app

TOKEN = "t" * 32
AUTH = {"Authorization": f"Bearer {TOKEN}"}


def wait_done(client, task_id, timeout=5.0):
    end = time.time() + timeout
    while time.time() < end:
        body = client.get(f"/v1/tasks/{task_id}", headers=AUTH).json()
        if body["status"] in ("done", "failed"):
            return body
        time.sleep(0.02)
    raise AssertionError("task did not finish")


class RemoteService(unittest.TestCase):
    def setUp(self):
        self.calls = []
        self.gate = threading.Event()
        self.gate.set()

        def recognise(data):
            self.gate.wait(5)
            self.calls.append(data)
            if data == b"broken":
                raise RecognizerError("bad_image", 400)
            return {"image": {"width": 4, "height": 3}, "detections": [], "crowded": False, "version": "test"}

        self.client = TestClient(create_app(token=TOKEN, recognise=recognise, health=lambda: True))

    def post(self, data, headers=AUTH):
        return self.client.post("/v1/tasks", files={"image": ("p.jpg", data, "image/jpeg")},
                                data={"width": "4", "height": "3"}, headers=headers)

    def test_requires_token(self):
        self.assertEqual(self.post(b"a", headers={}).status_code, 401)
        self.assertEqual(self.post(b"a", headers={"Authorization": "Bearer wrong"}).status_code, 401)
        self.assertEqual(self.client.get("/v1/tasks/x").status_code, 401)
        self.assertEqual(self.client.get("/v1/health").json()["backend"], "local")

    def test_result_and_same_photo_runs_once(self):
        first = self.post(b"photo").json()
        self.assertFalse(first["cached"])
        done = wait_done(self.client, first["task_id"])
        self.assertEqual(done["recognition"]["version"], "test")
        again = self.post(b"photo").json()
        self.assertTrue(again["cached"])
        self.assertEqual(again["task_id"], first["task_id"])
        self.assertEqual(again["status"], "done")
        self.assertEqual(self.calls, [b"photo"])

    def test_queue_position_while_busy(self):
        self.gate.clear()
        a = self.post(b"a").json()
        b = self.post(b"b").json()
        time.sleep(0.05)
        waiting = self.client.get(f"/v1/tasks/{b['task_id']}", headers=AUTH).json()
        self.assertEqual(waiting["status"], "queued")
        self.assertEqual(waiting["queue_ahead"], 1)
        self.gate.set()
        wait_done(self.client, a["task_id"])
        wait_done(self.client, b["task_id"])

    def test_failure_is_chinese_and_retry_runs_again(self):
        task = self.post(b"broken").json()
        failed = wait_done(self.client, task["task_id"])
        self.assertEqual(failed["code"], "bad_image")
        self.assertIn("照片", failed["error"])
        retry = self.post(b"broken").json()
        self.assertNotEqual(retry["task_id"], task["task_id"])

    def test_unknown_and_oversized(self):
        self.assertEqual(self.client.get("/v1/tasks/nope", headers=AUTH).status_code, 404)
        self.assertEqual(self.post(b"x" * (12 * 1024 * 1024 + 1)).status_code, 413)
        self.assertEqual(self.post(b"").status_code, 400)

    def test_short_token_is_refused(self):
        with self.assertRaises(RuntimeError):
            create_app(token="short", recognise=lambda d: {})


if __name__ == "__main__":
    unittest.main()
