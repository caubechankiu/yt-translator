import numpy as np
import pytest

from yt_tts import engine as engine_module
from yt_tts.audio import SAMPLE_RATE, trim
from yt_tts.engine import MODEL_RATE, DongLaoEngine, make_upsampler

VOICE = "Chiến Điền"


@pytest.mark.parametrize("superres", [False, pytest.param(True, marks=pytest.mark.model)])
def test_upsample_doubles_samples_and_keeps_pitch(superres):
    wave = (0.3 * np.sin(2 * np.pi * 220 * np.arange(MODEL_RATE + 1) / MODEL_RATE)).astype(np.float32)
    out = make_upsampler(superres)(wave)
    assert out.dtype == np.float32
    assert out.size == 2 * wave.size
    assert np.argmax(np.abs(np.fft.rfft(out))) * SAMPLE_RATE / out.size == pytest.approx(220, abs=2)


@pytest.mark.parametrize(("value", "superres"), [(None, True), ("1", True), ("0", False)])
def test_superres_setting(monkeypatch, value, superres):
    import donglaotts.onnx

    used = []
    monkeypatch.delenv("TTS_SUPERRES", raising=False)
    if value is not None:
        monkeypatch.setenv("TTS_SUPERRES", value)
    monkeypatch.setattr(engine_module, "download", lambda model: model)
    monkeypatch.setattr(donglaotts.onnx, "OnnxTTS", lambda folder: object())
    monkeypatch.setattr(engine_module, "make_upsampler", used.append)
    DongLaoEngine().voices()
    assert used == [superres]


def test_load_error_is_reported(monkeypatch):
    def fail(_):
        raise OSError("mất mạng")

    monkeypatch.setattr(engine_module, "download", fail)
    e = DongLaoEngine()
    with pytest.raises(RuntimeError, match="Không nạp được model DongLao-TTS: mất mạng"):
        e.voices()
    assert not e.ready


@pytest.mark.parametrize(("first", "calls"), [(0.5, [{}]), (0.02, [{}, {"eos_threshold": 2.0}]), (0, [{}, {"eos_threshold": 2.0}])])
def test_only_silent_sentences_are_read_again(monkeypatch, first, calls):
    used = []

    class Tts:
        load_voice = staticmethod(lambda source: source)

        def synthesize_long(self, text, voice, seed, **kw):
            assert seed == 0
            used.append(kw)
            return np.full(round((first if len(used) == 1 else 0.3) * MODEL_RATE), 0.3, np.float32)

    monkeypatch.setattr(DongLaoEngine, "_load", lambda self: self._ready.set())
    e = DongLaoEngine()
    e._tts, e._upsample = Tts(), lambda wave: wave
    assert e.speak("Không.", VOICE).size == round((first if len(calls) == 1 else 0.3) * MODEL_RATE)
    assert used == calls


@pytest.fixture(scope="module")
def engine():
    return DongLaoEngine()


@pytest.mark.model
def test_short_sentence_is_audible_and_repeatable(engine):
    first = engine.speak("Xin chào các bạn.", VOICE)
    assert 0.5 < trim(first).size / SAMPLE_RATE < 3
    assert np.array_equal(first, engine.speak("Xin chào các bạn.", VOICE))


@pytest.mark.model
@pytest.mark.parametrize("text", ["Không.", "Có.", "Vâng.", "Ồ.", "Rồi."])
def test_one_word_sentence_is_audible(engine, text):
    wave = engine.speak(text, VOICE)
    assert trim(wave).size / SAMPLE_RATE > 0.15
    assert np.array_equal(wave, engine.speak(text, VOICE))


@pytest.mark.model
def test_long_sentence_keeps_its_end(engine):
    clauses = [
        "Hôm nay chúng ta sẽ cùng nhau tìm hiểu cách một mô hình ngôn ngữ lớn được huấn luyện từ đầu",
        "bắt đầu từ việc thu thập và làm sạch một lượng dữ liệu khổng lồ lấy từ khắp nơi trên mạng",
        "sau đó chia nhỏ văn bản thành từng mảnh để máy tính có thể đọc và xử lý được dễ dàng hơn",
        "rồi cuối cùng là tinh chỉnh để mô hình trả lời đúng với những gì mà người dùng thật sự cần",
    ]
    text = ", ".join(clauses) + "."
    assert len(text) > 300
    whole = trim(engine.speak(text, VOICE)).size
    parts = sum(trim(engine.speak(c + ".", VOICE)).size for c in clauses)
    # Mất một vế thì chỉ còn khoảng 0.75.
    assert whole > 0.88 * parts
