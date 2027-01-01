import { describe, expect, it } from 'vitest';
import { alignTokens, buildMergePrompt, fallbackMerge, linesToWords, parseMerge, type DubPartPlan, type SourceWord } from '../src';
import fx from './fixtures/dub-merge.json';

const words = linesToWords(fx.lines);
const plan = (w: SourceWord[], cut: DubPartPlan['cut'] = 'end'): DubPartPlan => ({ index: 0, word_from: 0, word_to: w.length, cut });
const increasing = (xs: number[]) => xs.every((x, i) => i === 0 || x > xs[i - 1]!);
const one = (text: string, ms = 10_000) => linesToWords([{ n: 1, start_ms: 0, end_ms: ms, text }]);

describe('buildMergePrompt', () => {
  it('giữ nguyên các dòng, không đánh số', () => {
    const p = buildMergePrompt('Tiêu đề', words);
    expect(p.split('PHỤ ĐỀ:\n')[1]).toBe(fx.lines.map((l) => l.text).join('\n'));
    for (const rule of ['từ đệm', 'bỏ lửng', 'quá dài', 'Không diễn đạt lại', 'không tóm tắt']) expect(p).toContain(rule);
  });
});

describe('alignTokens', () => {
  it('từ lặp lại khớp đúng thứ tự', () => {
    const src = 'i think i think we can go and we can stop'.split(' ');
    const m = alignTokens(src, 'i think we can go we can stop'.split(' '));
    expect(m).toEqual([2, 3, 4, 5, 6, 8, 9, 10]);
  });
});

describe('parseMerge', () => {
  it('nhận câu trả lời thật 12 câu', () => {
    const r = parseMerge(words, 0, plan(words), fx.answer);
    if (!r.ok) throw new Error(r.error);
    expect(r.part.sentences).toHaveLength(12);
    expect(r.stats.match).toBeGreaterThan(0.94);
    expect(increasing(r.part.sentences.map((s) => s.start_ms))).toBe(true);
    // Mốc đã đo ở lần thử nghiệm.
    expect(Math.abs(r.part.sentences[2]!.start_ms - 1_237_630)).toBeLessThan(50);
    expect(r.part.sentences.at(-1)!.end_ms).toBe(1_301_600);
    r.part.sentences.slice(1).forEach((s, i) => expect(r.part.sentences[i]!.end_ms).toBe(s.start_ms));
  });
  it('cắt tại khoảng lặng: câu cuối chuyển sang phần sau', () => {
    const r = parseMerge(words, 0, plan(words, 'gap'), fx.answer);
    if (!r.ok) throw new Error(r.error);
    expect(r.part.sentences).toHaveLength(11);
    expect(words.slice(r.part.word_to).map((w) => w.text)).toEqual(['So', 'meaning']);
    expect(r.part.end_ms).toBe(words[r.part.word_to]!.start_ms);
  });
  it('câu bắt đầu giữa dòng', () => {
    const w = one('engineering. And when you see agents');
    const r = parseMerge(w, 0, plan(w), '[1] Engineering.\n[2] And when you see agents.');
    expect(r.ok && r.part.sentences[1]!.start_ms).toBe(w[1]!.start_ms);
    expect(w[1]!.start_ms).toBeGreaterThan(0);
  });
  it('từ chối bản bị diễn đạt lại', () => {
    const w = one('the quick brown fox jumps over the lazy dog today');
    const r = parseMerge(w, 0, plan(w), '[1] The quick brown fox leaps above the lazy hound today.');
    expect(r).toMatchObject({ ok: false, stats: { match: 0.7 } });
  });
  it('từ chối bản bị tóm tắt', () => {
    const r = parseMerge(words, 0, plan(words), fx.answer.split('\n').slice(0, 3).join('\n'));
    expect(r.ok).toBe(false);
    expect(r.stats!.match).toBeGreaterThan(0.9);
  });
  it('từ chối khi bỏ liền một đoạn dài dù tổng vẫn đủ', () => {
    const t = Array.from({ length: 120 }, (_, i) => `w${i}`);
    const w = one(t.join(' '));
    const r = parseMerge(w, 0, plan(w), `[1] ${t.slice(0, 50).join(' ')}\n[2] ${t.slice(80).join(' ')}`);
    expect(r).toMatchObject({ ok: false, stats: { match: 1, droppedRun: 30 } });
  });
  it('từ đệm không tính vào phần bị bỏ', () => {
    const w = one('uh so um you know we uh um ship it');
    expect(parseMerge(w, 0, plan(w), '[1] So we ship it.')).toMatchObject({ ok: true, stats: { coverage: 1, droppedRun: 0 } });
  });
  it('lời chen ngang bị đặt ra sau câu: gộp vào câu trước', () => {
    const w = one("I started out by asking you about books you'd read >> That's right. >> as a kid. And I feel like telling the story to a literate teenager.");
    const r = parseMerge(
      w, 0, plan(w),
      "[1] I started out by asking you about books you'd read as a kid.\n[2] That's right.\n[3] And I feel like telling the story to a literate teenager.",
    );
    expect(r.ok && r.part.sentences.map((s) => s.text)).toEqual([
      "I started out by asking you about books you'd read as a kid. That's right.",
      'And I feel like telling the story to a literate teenager.',
    ]);
  });
  it('ngưỡng từ khớp: nhận 88%, từ chối 84%', () => {
    const t = Array.from({ length: 100 }, (_, i) => `w${i}`);
    const w = one(t.join(' '));
    // Thay rải rác n từ bằng từ không có trong lời gốc.
    const swap = (n: number) => t.map((x, i) => (i % 5 === 2 && i < n * 5 ? `x${i}` : x)).join(' ');
    expect(parseMerge(w, 0, plan(w), `[1] ${swap(12)}`).ok).toBe(true);
    expect(parseMerge(w, 0, plan(w), `[1] ${swap(16)}`)).toMatchObject({ ok: false, error: expect.stringContaining('84%') });
  });
  it('từ chối câu không có mốc và câu trả lời rỗng', () => {
    const t = Array.from({ length: 80 }, (_, i) => `w${i}`).join(' ');
    const w = one(t);
    expect(parseMerge(w, 0, plan(w), `[1] Xyz.\n[2] ${t}`)).toMatchObject({ ok: false, error: expect.stringContaining('[1]') });
    expect(parseMerge(w, 0, plan(w), `[1] ${t}\n[2] Six words that are not there.`)).toMatchObject({ ok: false, error: expect.stringContaining('[2]') });
    expect(parseMerge(w, 0, plan(w), 'Xin lỗi')).toMatchObject({ ok: false });
  });
});

describe('fallbackMerge', () => {
  it('bỏ ký hiệu đổi người nói, ở cả hai cách ghép', () => {
    const w = one('>> Is it safe? >> No. >> Why not?');
    const want = ['Is it safe?', 'No.', 'Why not?'];
    expect(fallbackMerge(w, 0, plan(w)).sentences.map((s) => s.text)).toEqual(want);
    const r = parseMerge(w, 0, plan(w), '[1] >> Is it safe?\n[2] >> No.\n[3] >> Why not?');
    expect(r.ok && r.part.sentences.map((s) => s.text)).toEqual(want);
  });
  it('tách câu dài 63 giây ở liên từ, không mất từ nào', () => {
    const p = fallbackMerge(words, 0, plan(words));
    expect(p.sentences.length).toBeGreaterThan(5);
    expect(p.sentences.map((s) => s.text).join(' ')).toBe(words.map((w) => w.text).join(' '));
    expect(increasing(p.sentences.map((s) => s.start_ms))).toBe(true);
    for (const s of p.sentences) expect(s.end_ms - s.start_ms).toBeLessThan(16_000);
  });
  it('không có dấu câu và liên từ: cắt theo độ dài ở đầu dòng', () => {
    const w = linesToWords(Array.from({ length: 20 }, (_, i) => ({ n: i + 1, start_ms: i * 2500, end_ms: i * 2500 + 2500, text: `a${i} b${i} c${i}` })));
    const p = fallbackMerge(w, 0, plan(w, 'gap'));
    expect(p.sentences.length).toBeGreaterThan(1);
    for (const s of p.sentences) expect(s.end_ms - s.start_ms).toBeLessThanOrEqual(15_000);
    expect(p.word_to).toBeLessThan(w.length);
  });
  it('phần chỉ có một câu thì giữ nguyên dù cắt tại khoảng lặng', () => {
    const w = one('just one short thing', 2000);
    expect(fallbackMerge(w, 0, plan(w, 'gap'))).toMatchObject({ word_to: 4, sentences: [{ text: 'just one short thing' }] });
  });
});
