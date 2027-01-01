import json
import threading

import httpx
import numpy as np

from yt_tts.audio import SAMPLE_RATE
from yt_tts.backend import Backend

VIDEO = "aaaaaaaaaaa"


def tone(seconds: float) -> np.ndarray:
    t = np.arange(round(seconds * SAMPLE_RATE)) / SAMPLE_RATE
    return (0.3 * np.sin(2 * np.pi * 220 * t)).astype(np.float32)


class FakeEngine:
    """Mỗi câu là một tiếng bíp dài 0.5 giây. `hook` chạy trước mỗi câu."""

    def __init__(self, hook=None):
        self.spoken: list[tuple[str, str]] = []
        self.hook = hook

    def voices(self):
        return ["Hải Đăng", "Mai Anh"]

    def speak(self, text, voice):
        self.spoken.append((text, voice))
        if self.hook:
            self.hook(text)
        return tone(0.5)


class FakeApi:
    """Backend giả với đúng quy tắc phiên bản của API thật."""

    def __init__(self, parts: int, voice="Hải Đăng"):
        self.voice = voice
        self.total = parts
        self.parts = {i: self._part(i) for i in range(parts)}
        self.deleted = False
        self.errors: list[str] = []
        self.uploads: list[int] = []
        self.failures = 0  # số lần trả 503 trước khi hoạt động lại
        self.lock = threading.Lock()
        self.client = Backend("http://backend", "k", transport=httpx.MockTransport(self._handle), sleep=lambda _: None)

    @staticmethod
    def _part(i, rev="r1"):
        text = f"Câu của phần {i}."
        return {"start_ms": i * 2000, "end_ms": i * 2000 + 2000, "script": [{"start_ms": i * 2000, "end_ms": i * 2000 + 2000, "text": text}], "rev": f"{i}-{rev}", "cues": None}

    def change_voice(self, voice):
        self.voice = voice
        for i in self.parts:
            self.parts[i] = self._part(i, voice)

    def _handle(self, req: httpx.Request) -> httpx.Response:
        with self.lock:
            return self._reply(req)

    def _reply(self, req):
        assert req.headers["x-api-key"] == "k"
        if self.failures:
            self.failures -= 1
            return httpx.Response(503)
        if self.deleted:
            return httpx.Response(404)
        path = req.url.path.removeprefix(f"/api/videos/{VIDEO}/dubbing")
        if path == "":
            parts = [
                {"part_index": i, "has_script": True, "has_audio": p["cues"] is not None, "script_rev": p["rev"]}
                for i, p in self.parts.items()
            ]
            return httpx.Response(200, json={"voice": self.voice, "parts": parts})
        if path == "/finish":
            self.errors.append(json.loads(req.content)["error"])
            return httpx.Response(200, json={})
        i = int(path.split("/")[2])
        p = self.parts[i]
        if req.method == "GET":
            return httpx.Response(200, json={**p, "voice": self.voice, "script_rev": p["rev"]})
        body = req.content
        if p["rev"].encode() not in body:
            return httpx.Response(409)
        assert b"\x1a\x45\xdf\xa3" in body  # đầu file WebM
        self.uploads.append(i)
        p["cues"] = True
        return httpx.Response(200, json={})
