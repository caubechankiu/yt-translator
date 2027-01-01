"""Tính thời điểm, tốc độ và chỗ ngắt của từng câu. Hàm thuần, đơn vị giây, mốc 0 là đầu phần."""

import re
from dataclasses import dataclass

GAP = 0.08  # khoảng cách tối thiểu giữa hai câu
MIN_TEMPO = 1.1  # người dùng chọn: đọc ở tốc độ gốc của giọng nghe hơi chậm
MAX_TEMPO = 1.3
MAX_TEMPO_LAST = 1.6  # câu cuối phần, để audio không tràn sang phần sau
SLACK_KEPT = 0.5  # phần dư không cần rải vào các chỗ ngắt
MAX_PAUSE_ADD = 0.45  # kéo dài tối đa cho mỗi chỗ ngắt

_SENTENCE_END = re.compile(r"(?<=[.!?…])[\"”’')\]]*\s+")
_HAS_WORD = re.compile(r"\w")


@dataclass(frozen=True)
class Sentence:
    start: float
    end: float
    text: str


@dataclass(frozen=True)
class Placement:
    start: float
    tempo: float
    overflow: bool  # vẫn tràn khỏi phần dù đã đọc nhanh nhất


def split_text(text: str) -> list[str]:
    """Tách thành các câu; mẩu không có chữ nào được nhập vào câu trước."""
    out: list[str] = []
    pos = 0
    for m in [*_SENTENCE_END.finditer(text), None]:
        piece = text[pos : m.end() if m else len(text)].strip()
        pos = m.end() if m else len(text)
        if not piece:
            continue
        if _HAS_WORD.search(piece):
            out.append(piece)
        elif out:
            out[-1] += piece
    return out


def plan_sentences(script: list[dict], part_start_ms: int) -> list[Sentence]:
    """Rải các câu của mỗi mục trong khoảng thời gian của mục, theo tỉ lệ số ký tự."""
    out: list[Sentence] = []
    for item in script:
        start = (item["start_ms"] - part_start_ms) / 1000
        length = (item["end_ms"] - item["start_ms"]) / 1000
        texts = split_text(item["text"])
        total = sum(map(len, texts))
        done = 0
        for t in texts:
            s = start + length * done / total
            done += len(t)
            out.append(Sentence(s, start + length * done / total, t))
    return out


def place(planned_start: float, next_start: float | None, part_end: float, prev_end: float | None, voice: float) -> Placement:
    """Đặt một câu dài `voice` giây. `next_start` là `None` với câu cuối của phần."""
    start = planned_start if prev_end is None else max(planned_start, prev_end + GAP)
    last = next_start is None
    room = part_end - start if last else next_start - GAP - start
    wanted = voice / room if room > 0 else float("inf")
    tempo = min(MAX_TEMPO_LAST if last else MAX_TEMPO, max(MIN_TEMPO, wanted))
    return Placement(start, tempo, start + voice / tempo > part_end + 0.001)


def pause_extension(slack: float, pauses: int) -> float:
    """Số giây thêm vào mỗi chỗ ngắt khi câu kết thúc sớm `slack` giây."""
    if pauses == 0:
        return 0.0
    return min(MAX_PAUSE_ADD, max(0.0, slack - SLACK_KEPT) / pauses)
