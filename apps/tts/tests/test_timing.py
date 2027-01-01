import pytest

from yt_tts.timing import GAP, pause_extension, place, plan_sentences, split_text


def item(start, end, text):
    return {"start_ms": start, "end_ms": end, "text": text}


def test_split_text():
    assert split_text("Chào bạn. Bản 3.5 ra rồi! Thật à?") == ["Chào bạn.", "Bản 3.5 ra rồi!", "Thật à?"]
    assert split_text("Không có dấu câu") == ["Không có dấu câu"]
    assert split_text("Xong. ...") == ["Xong...."]
    assert split_text("  ") == []


def test_item_with_two_sentences_is_spread():
    a, b = plan_sentences([item(100_000, 112_000, "Câu một dài vừa. Câu hai dài vừa.")], 100_000)
    assert a.start == 0
    assert b.start == pytest.approx(6, abs=0.5)
    assert b.end == pytest.approx(12)


def test_sentence_waits_for_previous():
    p = place(5, 10, 60, prev_end=6, voice=2)
    assert p.start == pytest.approx(6 + GAP)


def test_sentence_never_starts_early():
    assert place(5, 10, 60, prev_end=2, voice=2).start == 5


def test_speeds_up_to_fit():
    p = place(0, 5, 60, None, voice=6)
    assert p.tempo == pytest.approx(1.2, abs=0.03)
    assert p.start + 6 / p.tempo <= 5


def test_speed_is_capped_and_next_is_late():
    p = place(0, 3, 60, None, voice=6)
    assert p.tempo == 1.3
    end = 6 / p.tempo
    assert place(3, 10, 60, end, voice=1).start == pytest.approx(end + GAP)


def test_speed_has_a_minimum_even_with_spare_time():
    assert place(0, 20, 60, None, voice=2).tempo == 1.1


def test_last_sentence_may_go_faster():
    p = place(55, None, 60, None, voice=7.5)
    assert p.tempo == pytest.approx(1.5)
    assert not p.overflow


def test_last_sentence_overflow():
    p = place(55, None, 60, None, voice=10)
    assert p.tempo == 1.6 and p.overflow
    assert place(55, None, 60, prev_end=61, voice=1).overflow


def test_pause_extension():
    assert pause_extension(4, 2) == 0.45
    assert pause_extension(0.9, 2) == pytest.approx(0.2)
    assert pause_extension(0.4, 2) == 0
    assert pause_extension(4, 0) == 0
