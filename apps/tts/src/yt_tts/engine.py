"""Bọc VieNeu-TTS: nạp model ở luồng nền và liệt kê giọng."""

import logging
import threading

import numpy as np

log = logging.getLogger(__name__)
LOAD_TIMEOUT = 600  # lần đầu phải tải model từ mạng


class VieneuEngine:
    def __init__(self) -> None:
        self._ready = threading.Event()
        self._error: str | None = None
        self._tts = None
        threading.Thread(target=self._load, name="load-model", daemon=True).start()

    def _load(self) -> None:
        try:
            from vieneu import Vieneu

            self._tts = Vieneu()
            log.info("Đã nạp model, có %d giọng", len(self._tts.list_preset_voices()))
        except Exception as e:  # lỗi được báo lại khi có yêu cầu dùng model
            log.exception("Không nạp được model")
            self._error = f"Không nạp được model VieNeu-TTS: {e}"
        finally:
            self._ready.set()

    @property
    def ready(self) -> bool:
        return self._ready.is_set() and self._error is None

    def _model(self):
        if not self._ready.wait(LOAD_TIMEOUT):
            raise RuntimeError("Model VieNeu-TTS chưa nạp xong")
        if self._error:
            raise RuntimeError(self._error)
        return self._tts

    def voices(self) -> list[str]:
        return [voice_id for _, voice_id in self._model().list_preset_voices()]

    def speak(self, text: str, voice: str) -> np.ndarray:
        return self._model().infer(text, voice=voice)
