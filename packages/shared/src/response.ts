import { ASR_MAX_LINES, ASR_MAX_MS } from './prompt';
import type { SourceKind, SourceLine, TranslatedCue } from './types';

export interface ResponseEntry {
  from: number;
  to: number;
  text: string;
}

const LINE_RE = /^\[(\d+)(?:\s*-\s*(\d+))?\]\s*(.+)$/;

/** Đọc các dòng dạng `[n] ...` hoặc `[a-b] ...`; dòng không khớp mẫu bị bỏ qua. */
export function parseResponse(text: string): ResponseEntry[] {
  const out: ResponseEntry[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const m = LINE_RE.exec(raw.trim());
    if (!m) continue;
    const from = Number(m[1]);
    const to = m[2] !== undefined ? Number(m[2]) : from;
    out.push({ from, to, text: m[3]!.trim() });
  }
  return out;
}

export type ValidationResult =
  | { ok: true; cues: TranslatedCue[] }
  | { ok: false; error: string };

const fail = (error: string): ValidationResult => ({ ok: false, error });

/** Kiểm tra kết quả kiểu 1:1 (`manual`) và gán mốc thời gian của dòng nguồn. */
export function validateManual(lines: SourceLine[], entries: ResponseEntry[]): ValidationResult {
  const byN = new Map(lines.map((l) => [l.n, l]));
  const seen = new Map<number, ResponseEntry>();
  for (const e of entries) {
    if (e.from !== e.to) return fail(`Dòng [${e.from}-${e.to}] không đúng dạng [n]`);
    if (!byN.has(e.from)) return fail(`Số thứ tự ${e.from} nằm ngoài chunk`);
    if (seen.has(e.from)) return fail(`Số thứ tự ${e.from} bị lặp`);
    if (!e.text) return fail(`Dòng ${e.from} rỗng`);
    seen.set(e.from, e);
  }
  const missing = lines.filter((l) => !seen.has(l.n)).map((l) => l.n);
  if (missing.length > 0) return fail(`Thiếu dòng: ${missing.slice(0, 10).join(', ')}`);
  return {
    ok: true,
    cues: lines.map((l) => ({
      from: l.n,
      to: l.n,
      start_ms: l.start_ms,
      end_ms: l.end_ms,
      text: seen.get(l.n)!.text,
    })),
  };
}

export interface AsrLimits {
  maxLines: number;
  maxMs: number;
}

/** Kiểm tra kết quả kiểu ghép câu (`asr`): khoảng liền nhau, phủ hết, không quá dài. */
export function validateAsr(
  lines: SourceLine[],
  entries: ResponseEntry[],
  limits: AsrLimits = { maxLines: ASR_MAX_LINES, maxMs: ASR_MAX_MS },
): ValidationResult {
  if (lines.length === 0) return fail('Chunk rỗng');
  if (entries.length === 0) return fail('Không có dòng kết quả nào');
  const byN = new Map(lines.map((l) => [l.n, l]));
  const first = lines[0]!.n;
  const last = lines[lines.length - 1]!.n;
  let expect = first;
  const cues: TranslatedCue[] = [];
  for (const e of entries) {
    const r = `[${e.from}-${e.to}]`;
    if (e.from > e.to) return fail(`Khoảng ${r} ngược`);
    if (e.from < first || e.to > last) return fail(`Khoảng ${r} nằm ngoài chunk`);
    if (e.from < expect) return fail(`Khoảng ${r} chồng lên khoảng trước hoặc sai thứ tự`);
    if (e.from > expect) return fail(`Bỏ sót dòng ${expect}..${e.from - 1}`);
    if (!e.text) return fail(`Khoảng ${r} rỗng`);
    const range = lines.filter((l) => l.n >= e.from && l.n <= e.to);
    // ChatGPT hay gộp quá giới hạn: tự tách thay vì loại cả chunk.
    cues.push(...splitLongRange(range, e.text, limits));
    expect = e.to + 1;
  }
  if (expect <= last) return fail(`Bỏ sót dòng ${expect}..${last}`);
  return { ok: true, cues };
}

/** Chia các dòng nguồn liên tiếp thành nhóm, mỗi nhóm không vượt giới hạn (một dòng đơn luôn hợp lệ). */
function groupLines(range: SourceLine[], limits: AsrLimits): SourceLine[][] {
  const groups: SourceLine[][] = [];
  let cur: SourceLine[] = [];
  for (const l of range) {
    const tooMany = cur.length + 1 > limits.maxLines;
    const tooLong = cur.length > 0 && l.end_ms - cur[0]!.start_ms > limits.maxMs;
    if (cur.length > 0 && (tooMany || tooLong)) {
      groups.push(cur);
      cur = [];
    }
    cur.push(l);
  }
  if (cur.length > 0) groups.push(cur);
  return groups;
}

/**
 * Tách một khoảng vượt giới hạn thành nhiều cue: chia câu dịch theo từ, tỉ lệ với độ dài
 * văn bản nguồn của từng nhóm, ưu tiên điểm cắt sau dấu câu gần đó.
 * Khoảng không vượt giới hạn (hoặc quá ít từ để chia) giữ nguyên một cue.
 */
export function splitLongRange(range: SourceLine[], text: string, limits: AsrLimits): TranslatedCue[] {
  const cueOf = (g: SourceLine[], t: string): TranslatedCue => ({
    from: g[0]!.n,
    to: g[g.length - 1]!.n,
    start_ms: g[0]!.start_ms,
    end_ms: g[g.length - 1]!.end_ms,
    text: t,
  });
  const groups = groupLines(range, limits);
  const words = text.split(/\s+/).filter(Boolean);
  if (groups.length <= 1 || words.length < groups.length) return [cueOf(range, text)];

  const weights = groups.map((g) => Math.max(1, g.reduce((s, l) => s + l.text.length, 0)));
  const total = weights.reduce((s, w) => s + w, 0);
  const cuts: number[] = [];
  let acc = 0;
  let prev = 0;
  for (let i = 0; i < groups.length - 1; i++) {
    acc += weights[i]!;
    const remainingGroups = groups.length - 1 - i;
    const lo = prev + 1;
    const hi = words.length - remainingGroups;
    let target = Math.min(hi, Math.max(lo, Math.round((acc / total) * words.length)));
    // Ưu tiên cắt sau từ kết thúc bằng dấu câu, trong phạm vi ±3 từ.
    for (let d = 0; d <= 3; d++) {
      const cand = [target + d, target - d].find((c) => c >= lo && c <= hi && /[.,;:!?…]$/.test(words[c - 1]!));
      if (cand !== undefined) {
        target = cand;
        break;
      }
    }
    cuts.push(target);
    prev = target;
  }
  const bounds = [0, ...cuts, words.length];
  return groups.map((g, i) => cueOf(g, words.slice(bounds[i]!, bounds[i + 1]!).join(' ')));
}

/** Parse + validate theo loại nguồn. */
export function parseAndValidate(
  kind: SourceKind,
  lines: SourceLine[],
  responseText: string,
): ValidationResult {
  const entries = parseResponse(responseText);
  return kind === 'manual' ? validateManual(lines, entries) : validateAsr(lines, entries);
}
