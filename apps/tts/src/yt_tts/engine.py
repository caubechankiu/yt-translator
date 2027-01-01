"""Bọc DongLao-TTS: nạp model ở luồng nền, liệt kê giọng và tạo giọng 48 kHz."""

import logging
import os
import threading
from collections.abc import Callable
from pathlib import Path

import numpy as np

from .audio import SAMPLE_RATE
from .voices import VOICES_DIR, builtin_voices, personal_voices

log = logging.getLogger(__name__)
LOAD_TIMEOUT = 600  # lần đầu phải tải model từ mạng

# Cố định revision để cùng phiên bản service luôn cho ra cùng một giọng đọc.
MODEL = ("DongLao/DongLao-TTS-v1-onnx", "2208bf6ac92f4677afdfef1c64a14078ddcc7d54")
SUPERRES_MODEL = ("DongLao/DongLao-AudioSR-v1-onnx", "4b91e0f289d4130a74b729b57ebf20cd38d953eb")
MODEL_RATE = 24_000
# Với câu một từ, model có thể báo hết câu trước khi kịp đọc. Ngưỡng cao hơn (mặc định -4) buộc nó đọc tiếp;
# không dùng cho mọi câu vì có thể kéo dài đuôi.
RETRY_EOS_THRESHOLD = 2.0
MIN_AUDIBLE = 0.1  # giây

Upsample = Callable[[np.ndarray], np.ndarray]


def download(model: tuple[str, str]) -> Path:
    """Thư mục chứa model; chỉ tải những tệp còn thiếu."""
    from donglaotts._hf import snapshot_download

    repo, revision = model
    return Path(snapshot_download(repo, revision=revision))


def make_upsampler(superres: bool) -> Upsample:
    """Nâng 24 kHz lên 48 kHz, bằng AudioSR (sinh thêm dải cao) hoặc resample thường."""
    if superres:
        from donglaotts.superres import AudioSR

        model = AudioSR(download(SUPERRES_MODEL))
        return lambda wave: model.upsample(wave, MODEL_RATE)

    from scipy.signal import resample_poly

    return lambda wave: resample_poly(wave, SAMPLE_RATE // MODEL_RATE, 1).astype(np.float32)


def is_audible(wave: np.ndarray) -> bool:
    loud = np.flatnonzero(np.abs(wave) > 0.01)
    return loud.size > 0 and loud[-1] - loud[0] >= MIN_AUDIBLE * MODEL_RATE


class DongLaoEngine:
    def __init__(self, voices_dir: Path = VOICES_DIR) -> None:
        self._voices_dir = voices_dir
        self._ready = threading.Event()
        self._error: str | None = None
        self._tts = None
        self._upsample: Upsample | None = None
        threading.Thread(target=self._load, name="load-model", daemon=True).start()

    def _load(self) -> None:
        try:
            from donglaotts.onnx import OnnxTTS

            superres = os.environ.get("TTS_SUPERRES", "1") != "0"
            self._tts = OnnxTTS(download(MODEL))
            self._upsample = make_upsampler(superres)
            log.info("Đã nạp model, nâng lên 48 kHz bằng %s", "AudioSR" if superres else "resample thường")
        except Exception as e:  # lỗi được báo lại khi có yêu cầu dùng model
            log.exception("Không nạp được model")
            self._error = f"Không nạp được model DongLao-TTS: {e}"
        finally:
            self._ready.set()

    @property
    def ready(self) -> bool:
        return self._ready.is_set() and self._error is None

    def _model(self):
        if not self._ready.wait(LOAD_TIMEOUT):
            raise RuntimeError("Model DongLao-TTS chưa nạp xong")
        if self._error:
            raise RuntimeError(self._error)
        return self._tts

    def voices(self) -> list[str]:
        """Giọng riêng trước, rồi tới giọng tiếng Việt có sẵn."""
        self._model()
        personal = personal_voices(self._voices_dir)
        return [*personal, *(name for name in builtin_voices() if name not in personal)]

    def speak(self, text: str, voice: str) -> np.ndarray:
        tts = self._model()
        source = personal_voices(self._voices_dir).get(voice) or builtin_voices().get(voice)
        if source is None:
            raise ValueError(f"Giọng “{voice}” không có trong danh sách")
        latents = tts.load_voice(source)
        wave = tts.synthesize_long(text, latents, seed=0)
        if not is_audible(wave):
            log.info("Câu không có tiếng, đọc lại: %s", text)
            wave = tts.synthesize_long(text, latents, seed=0, eos_threshold=RETRY_EOS_THRESHOLD)
        return self._upsample(wave)
