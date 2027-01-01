"""Xử lý sóng âm: cắt khoảng lặng, tìm chỗ ngắt, đổi tốc độ, nén Opus."""

import subprocess
import tempfile
from pathlib import Path

import numpy as np

SAMPLE_RATE = 48_000
BITRATE = "32k"
_WINDOW = SAMPLE_RATE // 100  # 10 ms
_SILENCE = 0.015
_MIN_PAUSE = 10  # cửa sổ, tức 100 ms
_FADE = 0.15


def _ffmpeg(args: list[str], data: bytes) -> bytes:
    res = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", *args], input=data, capture_output=True)
    if res.returncode != 0:
        raise RuntimeError(f"ffmpeg lỗi: {res.stderr.decode(errors='replace')[:500]}")
    return res.stdout


_RAW = ["-f", "f32le", "-ar", str(SAMPLE_RATE), "-ac", "1"]


def read_mono(path: Path, rate: int) -> np.ndarray:
    """Đọc tệp âm thanh bất kỳ, đổi sang mono ở tần số `rate`."""
    raw = _ffmpeg(["-i", str(path.resolve()), "-vn", "-f", "f32le", "-ar", str(rate), "-ac", "1", "pipe:1"], b"")
    return np.frombuffer(raw, dtype="<f4")


def trim(wave: np.ndarray) -> np.ndarray:
    """Cắt khoảng lặng hai đầu, chừa 20 ms đầu và 50 ms cuối."""
    loud = np.flatnonzero(np.abs(wave) > 0.01)
    if loud.size == 0:
        return wave[:0]
    return wave[max(0, loud[0] - SAMPLE_RATE // 50) : loud[-1] + SAMPLE_RATE // 20]


def change_tempo(wave: np.ndarray, tempo: float) -> np.ndarray:
    """Đổi tốc độ mà không đổi cao độ."""
    if abs(tempo - 1) < 0.005:
        return wave
    raw = _ffmpeg([*_RAW, "-i", "pipe:0", "-af", f"atempo={tempo:.4f}", *_RAW, "pipe:1"], wave.astype("<f4").tobytes())
    return np.frombuffer(raw, dtype="<f4")


def find_pauses(wave: np.ndarray) -> list[int]:
    """Vị trí giữa các khoảng im lặng từ 100 ms trở lên, không tính hai đầu câu."""
    n = len(wave) // _WINDOW
    quiet = np.abs(wave[: n * _WINDOW]).reshape(n, _WINDOW).max(axis=1) < _SILENCE
    edges = np.flatnonzero(np.diff(np.concatenate(([0], quiet.astype(np.int8), [0]))))
    return [int((a + b) // 2 * _WINDOW) for a, b in zip(edges[::2], edges[1::2]) if b - a >= _MIN_PAUSE and a > 0 and b < n]


def extend_pauses(wave: np.ndarray, pauses: list[int], seconds: float) -> np.ndarray:
    silence = np.zeros(round(seconds * SAMPLE_RATE), dtype=np.float32)
    if not pauses or silence.size == 0:
        return wave
    pieces = np.split(wave, pauses)
    return np.concatenate([x for p in pieces[:-1] for x in (p, silence)] + [pieces[-1]])


def cut_with_fade(wave: np.ndarray, samples: int) -> np.ndarray:
    """Cắt còn `samples` mẫu, giảm nhỏ dần ở cuối để không bị cụt."""
    out = wave[:samples].copy()
    fade = min(len(out), round(_FADE * SAMPLE_RATE))
    if fade:
        out[-fade:] *= np.linspace(1, 0, fade, dtype=np.float32)
    return out


def encode_webm(wave: np.ndarray) -> bytes:
    """Nén Opus mono trong WebM.

    Phải ghi ra file thay vì pipe: ffmpeg cần quay lại đầu file để ghi thời lượng và
    bảng mốc, thiếu chúng thì trình duyệt không tua được.
    """
    with tempfile.TemporaryDirectory() as d:
        out = Path(d) / "part.webm"
        args = [*_RAW, "-i", "pipe:0", "-c:a", "libopus", "-b:a", BITRATE, str(out)]
        _ffmpeg(args, np.clip(wave, -1, 1).astype("<f4").tobytes())
        return out.read_bytes()
