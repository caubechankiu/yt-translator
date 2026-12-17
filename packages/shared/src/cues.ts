import { CONTEXT_SIZE } from './prompt';
import type { ContextEntry, Cue, SourceLine, TranslatedCue } from './types';

/**
 * Tìm cue đang hiển thị tại thời điểm `t` (ms): `start_ms <= t < end_ms`.
 * `cues` phải được sắp xếp theo `start_ms`. Khi các cue chồng nhau, ưu tiên cue bắt đầu sau cùng.
 */
export function findCueIndex(cues: readonly Cue[], t: number): number {
  let lo = 0;
  let hi = cues.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid]!.start_ms <= t) {
      idx = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  for (let j = idx; j >= 0 && j >= idx - 3; j--) {
    if (t < cues[j]!.end_ms) return j;
  }
  return -1;
}

export function findCue(cues: readonly Cue[], t: number): Cue | null {
  const i = findCueIndex(cues, t);
  return i < 0 ? null : cues[i]!;
}

/** Sắp xếp ổn định theo `start_ms`. */
export function sortCues<T extends Cue>(cues: readonly T[]): T[] {
  return cues
    .map((c, i) => ({ c, i }))
    .sort((a, b) => a.c.start_ms - b.c.start_ms || a.i - b.i)
    .map((x) => x.c);
}

/** Lấy vài mục cuối của một chunk đã dịch làm ngữ cảnh cho chunk kế tiếp. */
export function buildContext(
  sourceLines: readonly SourceLine[],
  cues: readonly TranslatedCue[],
  size = CONTEXT_SIZE,
): ContextEntry[] {
  const byN = new Map(sourceLines.map((l) => [l.n, l.text]));
  return cues.slice(-size).map((c) => {
    const en: string[] = [];
    for (let n = c.from; n <= c.to; n++) {
      const t = byN.get(n);
      if (t) en.push(t);
    }
    return { from: c.from, to: c.to, en: en.join(' '), vi: c.text };
  });
}

/** Bỏ trường nội bộ, chỉ giữ `{start_ms, end_ms, text}`. */
export const toCue = (c: Cue): Cue => ({ start_ms: c.start_ms, end_ms: c.end_ms, text: c.text });
