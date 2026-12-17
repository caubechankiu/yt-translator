import { describe, expect, it } from 'vitest';
import { parseAndValidate, parseResponse, validateAsr, validateManual, type SourceLine } from '../src';

const L = (n: number, start: number, end: number): SourceLine => ({ n, start_ms: start, end_ms: end, text: `en ${n}` });
const lines = [L(41, 0, 2000), L(42, 2000, 4000), L(43, 4000, 6000), L(44, 6000, 7000), L(45, 7000, 9000)];

describe('parseResponse', () => {
  it('đọc [n] và [a-b], bỏ dòng không khớp mẫu', () => {
    expect(parseResponse('Đây là kết quả:\n[1] Xin chào\n  [2-3]  Bạn khỏe không?\nrác\n[4 - 5] Tốt')).toEqual([
      { from: 1, to: 1, text: 'Xin chào' },
      { from: 2, to: 3, text: 'Bạn khỏe không?' },
      { from: 4, to: 5, text: 'Tốt' },
    ]);
  });
});

describe('validateManual', () => {
  const ok = '[41] a\n[42] b\n[43] c\n[44] d\n[45] e';
  it('hợp lệ: gán mốc thời gian của dòng nguồn', () => {
    const r = parseAndValidate('manual', lines, ok);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.cues[0]).toEqual({ from: 41, to: 41, start_ms: 0, end_ms: 2000, text: 'a' });
      expect(r.cues.map((c) => c.text).join('')).toBe('abcde');
    }
  });
  it('hợp lệ khi sai thứ tự (sắp lại theo n)', () => {
    const r = parseAndValidate('manual', lines, '[42] b\n[41] a\n[43] c\n[44] d\n[45] e');
    expect(r.ok && r.cues.map((c) => c.text).join('')).toBe('abcde');
  });
  it.each([
    ['thiếu dòng', '[41] a\n[42] b\n[44] d\n[45] e', /Thiếu/],
    ['thừa dòng ngoài chunk', `${ok}\n[46] f`, /ngoài chunk/],
    ['lặp số', `${ok}\n[43] c2`, /lặp/],
    ['dạng khoảng', '[41-42] ab\n[43] c\n[44] d\n[45] e', /không đúng dạng/],
    ['không có gì', 'xin lỗi tôi không thể', /Thiếu/],
  ])('không hợp lệ: %s', (_name, text, err) => {
    const r = validateManual(lines, parseResponse(text));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(err);
  });
});

describe('validateAsr', () => {
  it('hợp lệ: [41-43] và [44-45]', () => {
    const r = validateAsr(lines, parseResponse('[41-43] Câu một.\n[44-45] Câu hai.'));
    expect(r).toEqual({
      ok: true,
      cues: [
        { from: 41, to: 43, start_ms: 0, end_ms: 6000, text: 'Câu một.' },
        { from: 44, to: 45, start_ms: 6000, end_ms: 9000, text: 'Câu hai.' },
      ],
    });
  });
  it('hợp lệ với [a] một dòng', () => {
    expect(validateAsr(lines, parseResponse('[41] x\n[42-43] y\n[44] z\n[45] w')).ok).toBe(true);
  });
  it.each([
    ['hở giữa', '[41-42] x\n[44-45] y', /Bỏ sót/],
    ['hở cuối', '[41-43] x\n[44] y', /Bỏ sót dòng 45/],
    ['hở đầu', '[42-45] x', /Bỏ sót dòng 41/],
    ['chồng', '[41-43] x\n[43-45] y', /chồng/],
    ['sai thứ tự', '[44-45] y\n[41-43] x', /Bỏ sót|chồng/],
    ['ngược', '[43-41] x\n[44-45] y', /ngược/],
    ['ngoài chunk', '[41-43] x\n[44-46] y', /ngoài chunk/],
    ['rỗng', 'không có gì', /Không có dòng/],
  ])('không hợp lệ: %s', (_name, text, err) => {
    const r = validateAsr(lines, parseResponse(text));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(err);
  });
  it('câu quá dài: vượt số dòng thì tự tách', () => {
    const r = validateAsr(lines, parseResponse('[41-45] một hai ba bốn năm'), { maxLines: 4, maxMs: 60000 });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.cues.map((c) => [c.from, c.to])).toEqual([[41, 44], [45, 45]]);
  });
  it('câu quá dài: vượt thời lượng thì tự tách, giữ đủ chữ và mốc thời gian', () => {
    const r = validateAsr(lines, parseResponse('[41-45] Câu một dài, câu hai cũng dài. Hết rồi'), { maxLines: 5, maxMs: 8000 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.cues.map((c) => [c.from, c.to, c.start_ms, c.end_ms])).toEqual([[41, 44, 0, 7000], [45, 45, 7000, 9000]]);
      expect(r.cues.map((c) => c.text).join(' ')).toBe('Câu một dài, câu hai cũng dài. Hết rồi');
      expect(r.cues.every((c) => c.text.length > 0)).toBe(true);
    }
  });
  it('tách ưu tiên cắt sau dấu câu', () => {
    const six = [L(1, 0, 3000), L(2, 3000, 6000), L(3, 6000, 9000), L(4, 9000, 12000)];
    const r = validateAsr(six, parseResponse('[1-4] a b c. d e f g h'), { maxLines: 5, maxMs: 6000 });
    expect(r.ok && r.cues.map((c) => c.text)).toEqual(['a b c.', 'd e f g h']);
  });
  it('quá ít từ để tách thì giữ một cue', () => {
    const r = validateAsr(lines, parseResponse('[41-45] x'), { maxLines: 5, maxMs: 8000 });
    expect(r.ok && r.cues).toEqual([{ from: 41, to: 45, start_ms: 0, end_ms: 9000, text: 'x' }]);
  });
  it('một dòng đơn dài hơn giới hạn thời lượng vẫn hợp lệ', () => {
    const long = [L(1, 0, 12000), L(2, 12000, 13000)];
    expect(validateAsr(long, parseResponse('[1] a\n[2] b')).ok).toBe(true);
  });
});
