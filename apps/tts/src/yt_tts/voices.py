"""Giọng riêng và giọng có sẵn, cùng lệnh `yt-tts-voice` tạo giọng riêng từ một tệp ghi âm.

Giọng riêng là dữ liệu cá nhân: chỉ nằm trong `apps/tts/voices/` và không vào git.
"""

import argparse
import os
import sys
import tempfile
import unicodedata
from functools import cache
from pathlib import Path

import numpy as np

from .audio import read_mono

VOICES_DIR = Path(__file__).resolve().parents[2] / "voices"
MAX_NAME = 100  # giới hạn của backend
MIN_SPEECH = 3.0  # giây

_RATE = 24_000
_WINDOW = _RATE // 100  # 10 ms
_LONG_PAUSE = 25  # cửa sổ: khoảng lặng dài hơn mức này bị rút ngắn
_KEPT_PAUSE = 15
_SPEECH_RANGE_DB = 30  # thấp hơn mức tiếng nói chừng này thì coi là lặng
_FLOOR_DB = -50


class VoiceError(Exception):
    pass


def _nfc(name: str) -> str:
    return unicodedata.normalize("NFC", name)


def personal_voices(folder: Path = VOICES_DIR) -> dict[str, Path]:
    """Tên giọng riêng -> tệp. Tên tệp trên macOS có thể ở dạng NFD nên phải chuẩn hóa."""
    files = {_nfc(f.stem): f for f in folder.glob("*.npy") if not f.name.startswith(".")}
    return dict(sorted(files.items()))


@cache
def builtin_voices() -> dict[str, str]:
    """Tên giọng tiếng Việt có sẵn -> id. Id là tên bỏ dấu, nên xếp theo id thì "Đ" nằm cạnh "D"."""
    from donglaotts.voices import voices

    return {_nfc(v["name"]): v["id"] for v in sorted(voices(), key=lambda v: v["id"]) if v["lang"] == "vi"}


def shorten_pauses(wave: np.ndarray) -> tuple[np.ndarray, float]:
    """Rút các khoảng lặng dài. Trả về sóng âm mới và số giây tiếng nói.

    Model chỉ dùng tối đa 5 giây đầu, nên bớt lặng thì chứa được nhiều tiếng nói hơn.
    """
    n = len(wave) // _WINDOW
    if n == 0:
        return wave[:0], 0.0
    frames = wave[: n * _WINDOW].reshape(n, _WINDOW)
    level = 10 * np.log10(np.mean(frames**2, axis=1) + 1e-10)
    quiet = level < max(np.percentile(level, 90) - _SPEECH_RANGE_DB, _FLOOR_DB)
    edges = np.flatnonzero(np.diff(np.concatenate(([0], quiet.astype(np.int8), [0]))))
    keep = np.ones(n, dtype=bool)
    speech = n
    for a, b in zip(edges[::2], edges[1::2]):
        if b - a > _LONG_PAUSE:
            keep[a + _KEPT_PAUSE // 2 : b - (_KEPT_PAUSE - _KEPT_PAUSE // 2)] = False
            speech -= b - a
    return frames[keep].ravel(), speech * _WINDOW / _RATE


def encode_voice(wave: np.ndarray) -> np.ndarray:
    from donglaotts.onnx import VoiceEncoder

    from .engine import MODEL, download

    return VoiceEncoder(download(MODEL)).encode(wave, _RATE)


def create_voice(name: str, recording: Path, folder: Path = VOICES_DIR, force: bool = False) -> Path:
    name = _nfc(name).strip()
    if not name or len(name) > MAX_NAME or "/" in name or name.startswith(".") or not name.isprintable():
        raise VoiceError(f"Tên giọng phải có từ 1 đến {MAX_NAME} ký tự, không chứa “/” và không bắt đầu bằng dấu chấm")
    if name in builtin_voices():
        raise VoiceError(f"“{name}” là tên một giọng có sẵn. Hãy chọn tên khác")
    target = personal_voices(folder).get(name, folder / f"{name}.npy")
    if target.exists() and not force:
        raise VoiceError(f"Đã có giọng “{name}”. Chọn tên khác, hoặc thêm --force để ghi đè")
    if not recording.is_file():
        raise VoiceError(f"Không tìm thấy tệp {recording}")
    try:
        wave = read_mono(recording, _RATE)
    except RuntimeError as e:
        raise VoiceError(f"Không đọc được {recording}: {e}") from None
    wave, speech = shorten_pauses(wave)
    if speech < MIN_SPEECH:
        raise VoiceError(f"Bản ghi âm chỉ có {speech:.1f} giây tiếng nói, cần ít nhất {MIN_SPEECH:.0f} giây")
    voice = encode_voice(wave)

    folder.mkdir(parents=True, exist_ok=True)
    # Ghi qua tệp tạm để lỗi giữa chừng không làm hỏng giọng cũ.
    fd, tmp = tempfile.mkstemp(dir=folder, prefix=".", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as f:
            np.save(f, voice)
        os.replace(tmp, target)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise
    return target


def main() -> None:
    p = argparse.ArgumentParser(prog="yt-tts-voice", description="Tạo giọng riêng từ một tệp ghi âm, ngay trên máy này.")
    p.add_argument("name", help="tên giọng, ví dụ “Giọng của tôi”")
    p.add_argument("recording", type=Path, help="tệp ghi âm một người nói, có ít nhất 3 giây tiếng nói")
    p.add_argument("--force", action="store_true", help="ghi đè giọng riêng trùng tên")
    args = p.parse_args()
    try:
        target = create_voice(args.name, args.recording, force=args.force)
    except VoiceError as e:
        sys.exit(str(e))
    except FileNotFoundError as e:
        sys.exit("Không tìm thấy ffmpeg. Cài bằng: brew install ffmpeg" if e.filename == "ffmpeg" else str(e))
    print(f"Đã tạo giọng “{_nfc(target.stem)}”: {target}")
