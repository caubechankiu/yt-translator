import { CHUNK_TARGET, CHUNK_WINDOW } from './chunk';
import type { DubPartPlan, SourceWord } from './dub-types';
import type { SourceLine } from './types';

/** Nối các dòng nguồn thành dãy từ; thời điểm của từ nội suy theo vị trí ký tự trong dòng. */
export function linesToWords(lines: readonly SourceLine[]): SourceWord[] {
  const words: SourceWord[] = [];
  let prev = 0;
  lines.forEach((l, line) => {
    const dur = Math.max(0, l.end_ms - l.start_ms);
    const at = (i: number) => l.start_ms + (dur * i) / l.text.length;
    for (const m of l.text.matchAll(/\S+/g)) {
      // Dòng nguồn có thể chồng nhau; giữ cho mốc của từ không đi lùi.
      const start = Math.max(prev, Math.round(at(m.index)));
      const end = Math.max(start, Math.round(at(m.index + m[0].length)));
      words.push({ text: m[0], start_ms: start, end_ms: end, line });
      prev = start;
    }
  });
  return words;
}

/** Bỏ ký hiệu đổi người nói `>>` của phụ đề: không đọc lên và không hiện ra. */
export const stripSpeakerMarks = (text: string) => text.replace(/>>+\s*/g, '').trim();

const ABBREVIATION_RE = /^(?:mr|mrs|ms|dr|prof|st|vs|etc|e\.g|i\.e)\.$/i;

/** Từ này có kết thúc một câu không (`.`, `?`, `!`, kèm dấu đóng ngoặc nếu có). */
export function endsSentence(word: string): boolean {
  return /[.?!]["”’')\]]*$/.test(word) && !/(?:\.{2,}|…)$/.test(word) && !ABBREVIATION_RE.test(word);
}

/**
 * Chia dãy từ thành các phần khoảng `target` dòng. Trong cửa sổ ±`window` dòng, cắt ở chỗ
 * kết thúc câu gần mục tiêu nhất; không có thì cắt ở khoảng lặng lớn nhất giữa hai dòng.
 */
export function planParts(
  words: readonly SourceWord[],
  target = CHUNK_TARGET,
  window = CHUNK_WINDOW,
): DubPartPlan[] {
  const n = words.length;
  if (n === 0) return [];
  // pos[i]: số dòng đã đi qua tính đến hết từ i.
  const perLine = new Map<number, number>();
  for (const w of words) perLine.set(w.line, (perLine.get(w.line) ?? 0) + 1);
  const pos: number[] = [];
  let inLine = 0;
  let lineCount = -1;
  words.forEach((w, i) => {
    if (i === 0 || words[i - 1]!.line !== w.line) {
      inLine = 0;
      lineCount++;
    }
    inLine++;
    pos.push(lineCount + inLine / perLine.get(w.line)!);
  });

  const parts: DubPartPlan[] = [];
  const total = pos[n - 1]!;
  let from = 0;
  while (true) {
    const base = from === 0 ? 0 : pos[from - 1]!;
    if (total - base <= target + window) break;
    let sentence = { end: -1, dist: Infinity };
    let gap = { end: -1, size: -Infinity, dist: Infinity };
    for (let i = from; i < n - 1; i++) {
      const size = pos[i]! - base;
      if (size < target - window) continue;
      if (size > target + window) break;
      const dist = Math.abs(size - target);
      if (endsSentence(words[i]!.text) && dist < sentence.dist) sentence = { end: i, dist };
      if (words[i + 1]!.line !== words[i]!.line) {
        const silence = words[i + 1]!.start_ms - words[i]!.end_ms;
        if (silence > gap.size || (silence === gap.size && dist < gap.dist)) gap = { end: i, size: silence, dist };
      }
    }
    const cut = sentence.end >= 0 ? 'sentence' : 'gap';
    const end = (cut === 'sentence' ? sentence.end : gap.end) + 1;
    parts.push({ index: parts.length, word_from: from, word_to: end, cut });
    from = end;
  }
  parts.push({ index: parts.length, word_from: from, word_to: n, cut: 'end' });
  return parts;
}

/** Khoảng thời gian của các từ `[from, to)`; phần sau bắt đầu đúng lúc phần trước kết thúc. */
export function wordRangeMs(words: readonly SourceWord[], from: number, to: number) {
  const end = to < words.length ? words[to]!.start_ms : Math.max(...words.slice(from, to).map((w) => w.end_ms));
  return { start_ms: words[from]!.start_ms, end_ms: end };
}
