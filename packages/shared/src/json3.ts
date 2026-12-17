import type { SourceKind, SourceLine } from './types';

interface Json3Seg {
  utf8?: string;
}
interface Json3Event {
  tStartMs?: number;
  dDurationMs?: number;
  aAppend?: number;
  segs?: Json3Seg[];
}
export interface Json3 {
  events?: Json3Event[];
}

function normalizeText(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Chuyển phụ đề định dạng json3 của YouTube thành danh sách dòng 1..N.
 * - Bỏ event không có chữ (chỉ `\n` hoặc rỗng).
 * - Event `aAppend` (ASR) được gộp vào dòng trước.
 * - Với ASR, mốc kết thúc của mỗi dòng bị cắt tại mốc bắt đầu của dòng sau
 *   (ASR hiển thị chồng 2 dòng nên thời lượng gốc bị phóng đại).
 */
export function parseJson3(data: Json3, kind: SourceKind): SourceLine[] {
  const raw: { start_ms: number; end_ms: number; text: string }[] = [];
  for (const ev of data.events ?? []) {
    if (!ev.segs) continue;
    const text = normalizeText(ev.segs.map((s) => s.utf8 ?? '').join(''));
    const start = ev.tStartMs ?? 0;
    const end = start + (ev.dDurationMs ?? 0);
    if (ev.aAppend) {
      const prev = raw[raw.length - 1];
      if (prev) {
        if (text) prev.text = normalizeText(`${prev.text} ${text}`);
        prev.end_ms = Math.max(prev.end_ms, end);
        continue;
      }
    }
    if (!text) continue;
    raw.push({ start_ms: start, end_ms: end, text });
  }
  raw.sort((a, b) => a.start_ms - b.start_ms);
  if (kind === 'asr') {
    for (let i = 0; i < raw.length - 1; i++) {
      const cur = raw[i]!;
      const next = raw[i + 1]!;
      if (next.start_ms > cur.start_ms && cur.end_ms > next.start_ms) cur.end_ms = next.start_ms;
    }
  }
  return raw.map((l, i) => ({ n: i + 1, ...l }));
}
