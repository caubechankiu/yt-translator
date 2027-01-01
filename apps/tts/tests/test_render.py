import json
import subprocess

import numpy as np
import pytest
from fakes import tone

from yt_tts import audio
from yt_tts.audio import SAMPLE_RATE as SR
from yt_tts.render import render_part


def item(start, end, text):
    return {"start_ms": start, "end_ms": end, "text": text}


def render(script, lengths, start=10_000, end=20_000):
    waves = iter(lengths)
    return render_part(script, start, end, lambda _: np.concatenate([np.zeros(SR // 4), tone(next(waves)), np.zeros(SR // 4)]))


def test_cues_follow_real_start():
    r = render([item(10_000, 12_000, "Một."), item(12_000, 20_000, "Hai.")], [3.5, 1])
    assert r.wave.size == 10 * SR
    first, second = r.cues
    assert first["start_ms"] == 10_000
    # Câu một đọc ở 1.3x vẫn tràn, nên mốc của câu hai là lúc nó thật sự bắt đầu.
    assert second["start_ms"] == pytest.approx(first["end_ms"] + 80, abs=2)
    assert second["start_ms"] > 12_500


def test_last_sentence_is_cut_at_part_end(caplog):
    r = render([item(18_000, 20_000, "Dài quá.")], [5])
    assert r.cues[0]["end_ms"] == 20_000
    assert abs(r.wave[-1]) < 0.01
    assert "cắt bớt" in caplog.text


def test_find_and_extend_pauses():
    wave = np.concatenate([tone(0.5), np.zeros(round(0.15 * SR), np.float32), tone(0.5), np.zeros(round(0.05 * SR), np.float32), tone(0.5)])
    (p,) = audio.find_pauses(wave)
    assert 0.5 < p / SR < 0.65
    assert audio.extend_pauses(wave, [p], 0.4).size == wave.size + round(0.4 * SR)


def test_tempo_keeps_pitch():
    out = audio.change_tempo(tone(2), 1.25)
    assert out.size / SR == pytest.approx(1.6, abs=0.05)
    assert np.argmax(np.abs(np.fft.rfft(out))) * SR / out.size == pytest.approx(220, abs=3)


def test_encode_is_opus_with_exact_length(tmp_path):
    f = tmp_path / "a.webm"
    f.write_bytes(audio.encode_webm(tone(12.345)))
    out = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"], capture_output=True).stdout
    assert len(out) / 4 / SR == pytest.approx(12.345, abs=0.03)
    info = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", f], capture_output=True).stdout)
    assert (info["streams"][0]["codec_name"], info["streams"][0]["channels"]) == ("opus", 1)
    # Thiếu thời lượng và bảng mốc (Cues) thì trình duyệt không tua được.
    assert float(info["format"]["duration"]) == pytest.approx(12.345, abs=0.03)
    assert b"\x1c\x53\xbb\x6b" in f.read_bytes()
