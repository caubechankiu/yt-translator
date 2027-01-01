"""Hàng đợi một luồng: lần lượt tạo giọng cho các phần có lời mà chưa có audio."""

import logging
import threading
import time
from collections import deque
from typing import Protocol

import numpy as np

from .audio import encode_webm
from .backend import Backend, Gone
from .render import render_part

log = logging.getLogger(__name__)


class Engine(Protocol):
    def voices(self) -> list[str]: ...
    def speak(self, text: str, voice: str) -> np.ndarray: ...


class Worker:
    def __init__(self, backend: Backend, engine: Engine) -> None:
        self._backend = backend
        self._engine = engine
        self._lock = threading.Condition()
        self._queue: deque[str] = deque()
        self._running: str | None = None
        self._part: int | None = None

    def start(self) -> None:
        threading.Thread(target=self._loop, name="tts-worker", daemon=True).start()

    def submit(self, video_id: str) -> None:
        """Yêu cầu lặp lại chỉ được xếp một lần; video đang chạy sẽ được xem lại sau khi xong."""
        with self._lock:
            if video_id not in self._queue:
                self._queue.append(video_id)
                self._lock.notify_all()

    def status(self) -> dict:
        with self._lock:
            return {"running": self._running, "part": self._part, "queue": list(self._queue)}

    def wait_idle(self, timeout: float = 10) -> bool:
        """Dùng cho test."""
        with self._lock:
            return self._lock.wait_for(lambda: not self._queue and self._running is None, timeout)

    def _loop(self) -> None:
        while True:
            with self._lock:
                self._lock.wait_for(lambda: self._queue)
                self._running = self._queue.popleft()
            video_id = self._running
            try:
                self._process(video_id)
            except Gone:
                log.info("%s: lồng tiếng đã bị xóa, ngừng xử lý", video_id)
            except Exception as e:
                log.exception("%s: lỗi", video_id)
                self._report(video_id, e)
            finally:
                with self._lock:
                    self._running = self._part = None
                    self._lock.notify_all()

    def _report(self, video_id: str, error: Exception) -> None:
        where = f"Tạo giọng phần {self._part + 1}" if self._part is not None else "Tạo giọng"
        try:
            self._backend.stop(video_id, f"{where}: {error}")
        except Exception:
            log.exception("%s: không báo được lỗi cho backend", video_id)

    def _process(self, video_id: str) -> None:
        outdated: set[str] = set()
        while True:
            dubbing = self._backend.dubbing(video_id)
            todo = [
                p["part_index"]
                for p in dubbing["parts"]
                if p["has_script"] and not p["has_audio"] and p["script_rev"] not in outdated
            ]
            if not todo:
                return
            self._part = min(todo)
            try:
                rev = self._make_part(video_id, self._part)
            except Gone:
                # Lời, giọng vừa đổi hoặc bị xóa: bỏ kết quả và đọc lại trạng thái.
                outdated.update(p["script_rev"] for p in dubbing["parts"] if p["part_index"] == self._part)
                continue
            log.info("%s: xong phần %d (%s)", video_id, self._part + 1, rev)

    def _make_part(self, video_id: str, part: int) -> str:
        s = self._backend.script(video_id, part)
        if not s["script"]:
            raise Gone("lời đã bị xóa")
        voice = s["voice"]
        if voice not in self._engine.voices():
            raise ValueError(f"Giọng “{voice}” không có trong danh sách")
        t = time.monotonic()
        r = render_part(s["script"], s["start_ms"], s["end_ms"], lambda text: self._engine.speak(text, voice))
        if not r.cues:
            raise RuntimeError("Model không tạo ra tiếng nào")
        data = encode_webm(r.wave)
        log.info(
            "%s: phần %d dài %.0f giây, tạo trong %.0f giây, %d KB",
            video_id, part + 1, (s["end_ms"] - s["start_ms"]) / 1000, time.monotonic() - t, len(data) // 1024,
        )
        self._backend.put_audio(video_id, part, s["script_rev"], r.cues, data)
        return s["script_rev"]
