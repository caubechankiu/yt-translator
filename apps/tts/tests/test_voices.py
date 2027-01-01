import unicodedata

import numpy as np
import pytest

from yt_tts import voices
from yt_tts.engine import DongLaoEngine
from yt_tts.voices import VoiceError, builtin_voices, create_voice, personal_voices, shorten_pauses

SR = 24_000
MINE = "Giọng của tôi"


def speech(seconds):
    t = np.arange(round(seconds * SR)) / SR
    return (0.3 * np.sin(2 * np.pi * 220 * t)).astype(np.float32)


def silence(seconds):
    return np.zeros(round(seconds * SR), np.float32)


def recording(path, *pieces):
    import soundfile as sf

    sf.write(path, np.concatenate(pieces), SR)
    return path


@pytest.fixture
def folder(tmp_path):
    return tmp_path / "voices"


@pytest.fixture(autouse=True)
def encoder(monkeypatch):
    """Thay bộ mã hóa thật; trả về danh sách các đoạn âm thanh đã được mã hóa."""
    calls = []

    def encode(wave):
        calls.append(wave)
        return np.full((5, 64), len(calls), np.float32)

    monkeypatch.setattr(voices, "encode_voice", encode)
    return calls


@pytest.fixture
def engine(monkeypatch, folder):
    monkeypatch.setattr(DongLaoEngine, "_load", lambda self: self._ready.set())
    return DongLaoEngine(folder)


def test_personal_voices_come_first_and_appear_without_restart(engine, folder, tmp_path):
    builtin = engine.voices()
    assert len(builtin) == 611
    assert "Chiến Điền" in builtin
    assert "Graham Cole" not in builtin  # giọng tiếng Anh
    create_voice(MINE, recording(tmp_path / "a.wav", speech(4)), folder)
    assert engine.voices() == [MINE, *builtin]


def test_builtin_voices_are_sorted_by_name_ignoring_accents():
    names = list(builtin_voices())
    assert names.index("An Duyên") < names.index("Chiến Điền") < names.index("Đức Vĩ") < names.index("Vi Vân")


def test_decomposed_file_name_matches(engine, folder):
    folder.mkdir()
    np.save(folder / f"{unicodedata.normalize('NFD', MINE)}.npy", np.zeros((5, 64), np.float32))
    assert engine.voices()[0] == MINE


def test_temporary_files_are_not_voices(engine, folder):
    folder.mkdir()
    (folder / ".x.npy").write_bytes(b"")
    (folder / "ghi-chu.txt").write_bytes(b"")
    assert personal_voices(folder) == {}


def test_shorten_pauses():
    wave, seconds = shorten_pauses(np.concatenate([silence(1), speech(2), silence(0.2), speech(1), silence(2), speech(1)]))
    # Khoảng lặng 0.2 giây được giữ nguyên, hai khoảng dài còn 0.15 giây.
    assert len(wave) / SR == pytest.approx(0.15 + 2 + 0.2 + 1 + 0.15 + 1, abs=0.03)
    assert seconds == pytest.approx(4.2, abs=0.03)


def test_create_writes_voice_from_shortened_recording(folder, tmp_path, encoder):
    f = create_voice(unicodedata.normalize("NFD", MINE), recording(tmp_path / "a.wav", speech(2), silence(3), speech(2)), folder)
    assert personal_voices(folder) == {MINE: f}
    assert np.load(f).shape == (5, 64)
    assert len(encoder[0]) / SR == pytest.approx(4.15, abs=0.03)
    assert [p.name for p in folder.iterdir()] == [f.name]  # không còn tệp tạm


def test_unreadable_recording(folder, tmp_path):
    broken = tmp_path / "a.mp3"
    broken.write_bytes(b"khong phai am thanh")
    with pytest.raises(VoiceError, match="Không đọc được"):
        create_voice(MINE, broken, folder)
    with pytest.raises(VoiceError, match="Không tìm thấy"):
        create_voice(MINE, tmp_path / "khong-co.mp3", folder)
    assert personal_voices(folder) == {}


@pytest.mark.parametrize("pieces", [[speech(2.5), silence(5)], [silence(10)], [silence(0)]])
def test_too_little_speech(folder, tmp_path, pieces):
    with pytest.raises(VoiceError, match="giây tiếng nói"):
        create_voice(MINE, recording(tmp_path / "a.wav", *pieces), folder)
    assert personal_voices(folder) == {}


@pytest.mark.parametrize("name", ["", "  ", "a/b", ".an", "x" * 101, "a\nb"])
def test_invalid_name(folder, tmp_path, name):
    with pytest.raises(VoiceError, match="Tên giọng"):
        create_voice(name, recording(tmp_path / "a.wav", speech(4)), folder)


def test_duplicate_personal_voice_needs_force(folder, tmp_path):
    source = recording(tmp_path / "a.wav", speech(4))
    f = create_voice(MINE, source, folder)
    with pytest.raises(VoiceError, match="--force"):
        create_voice(MINE, source, folder)
    assert np.load(f)[0, 0] == 1
    create_voice(MINE, source, folder, force=True)
    assert np.load(f)[0, 0] == 2


def test_failed_overwrite_keeps_old_voice(folder, tmp_path, monkeypatch):
    source = recording(tmp_path / "a.wav", speech(4))
    f = create_voice(MINE, source, folder)
    monkeypatch.setattr(voices.np, "save", lambda *_: (_ for _ in ()).throw(OSError("đĩa đầy")))
    with pytest.raises(OSError):
        create_voice(MINE, source, folder, force=True)
    monkeypatch.undo()
    assert np.load(f)[0, 0] == 1
    assert [p.name for p in folder.iterdir()] == [f.name]


@pytest.mark.parametrize("force", [False, True])
def test_builtin_name_is_refused(folder, tmp_path, force):
    with pytest.raises(VoiceError, match="giọng có sẵn"):
        create_voice("Chiến Điền", recording(tmp_path / "a.wav", speech(4)), folder, force=force)
