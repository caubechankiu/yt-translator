"""Ghép giọng của các câu thành một file audio dài đúng bằng phần."""

import logging
from collections.abc import Callable
from dataclasses import dataclass

import numpy as np

from . import audio
from .audio import SAMPLE_RATE
from .timing import pause_extension, place, plan_sentences

log = logging.getLogger(__name__)

Speak = Callable[[str], np.ndarray]
"""Nhận một câu, trả về sóng âm mono 48 kHz."""


@dataclass(frozen=True)
class RenderedPart:
    wave: np.ndarray
    cues: list[dict]  # {start_ms, end_ms, text} theo thời gian video


def render_part(script: list[dict], start_ms: int, end_ms: int, speak: Speak) -> RenderedPart:
    sentences = plan_sentences(script, start_ms)
    part_end = (end_ms - start_ms) / 1000
    mix = np.zeros(round(part_end * SAMPLE_RATE), dtype=np.float32)
    cues: list[dict] = []
    prev_end: float | None = None

    for i, s in enumerate(sentences):
        voice = audio.trim(np.asarray(speak(s.text), dtype=np.float32).ravel())
        if voice.size == 0:
            log.warning("Không có tiếng cho câu: %s", s.text)
            continue
        next_start = sentences[i + 1].start if i + 1 < len(sentences) else None
        p = place(s.start, next_start, part_end, prev_end, voice.size / SAMPLE_RATE)
        at = round(p.start * SAMPLE_RATE)
        if at >= mix.size:
            log.warning("Hết chỗ trong phần, bỏ câu: %s", s.text)
            continue
        voice = audio.change_tempo(voice, p.tempo)
        slack = (part_end if next_start is None else next_start) - p.start - voice.size / SAMPLE_RATE
        pauses = audio.find_pauses(voice)
        voice = audio.extend_pauses(voice, pauses, pause_extension(slack, len(pauses)))
        if at + voice.size > mix.size:
            if p.overflow:
                log.warning("Câu tràn khỏi phần, cắt bớt %.1f giây: %s", (at + voice.size - mix.size) / SAMPLE_RATE, s.text)
            voice = audio.cut_with_fade(voice, mix.size - at)
        mix[at : at + voice.size] += voice
        prev_end = (at + voice.size) / SAMPLE_RATE
        cues.append(
            {"start_ms": start_ms + round(p.start * 1000), "end_ms": start_ms + round(prev_end * 1000), "text": s.text}
        )
    return RenderedPart(mix, cues)
