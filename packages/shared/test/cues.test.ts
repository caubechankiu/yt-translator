import { describe, expect, it } from 'vitest';
import { buildContext, findCue, findCueIndex, sortCues, type Cue } from '../src';

const cues: Cue[] = [
  { start_ms: 1000, end_ms: 2000, text: 'a' },
  { start_ms: 2000, end_ms: 3000, text: 'b' },
  { start_ms: 5000, end_ms: 8000, text: 'c' },
  { start_ms: 7000, end_ms: 9000, text: 'd' },
];

describe('findCue', () => {
  it('trả cue có start <= t < end', () => {
    expect(findCue(cues, 1000)?.text).toBe('a');
    expect(findCue(cues, 1999)?.text).toBe('a');
    expect(findCue(cues, 2000)?.text).toBe('b');
    expect(findCue(cues, 5500)?.text).toBe('c');
  });
  it('khoảng không có phụ đề trả null', () => {
    expect(findCue(cues, 0)).toBeNull();
    expect(findCue(cues, 4000)).toBeNull();
    expect(findCue(cues, 9000)).toBeNull();
    expect(findCue([], 100)).toBeNull();
  });
  it('cue chồng nhau: ưu tiên cue bắt đầu sau', () => {
    expect(findCue(cues, 7500)?.text).toBe('d');
    expect(findCueIndex(cues, 8500)).toBe(3);
  });
  it('tua bất kỳ cho kết quả như quét tuyến tính', () => {
    for (let t = 0; t < 10000; t += 137) {
      const linear = cues.reduce<number>((acc, c, i) => (c.start_ms <= t && t < c.end_ms ? i : acc), -1);
      expect(findCueIndex(cues, t)).toBe(linear);
    }
  });
  it('sortCues ổn định', () => {
    expect(sortCues([cues[2]!, cues[0]!, cues[1]!]).map((c) => c.text)).toEqual(['a', 'b', 'c']);
  });
});

describe('buildContext', () => {
  it('lấy 5 mục cuối kèm văn bản EN theo khoảng', () => {
    const src = Array.from({ length: 10 }, (_, i) => ({ n: i + 1, start_ms: i, end_ms: i + 1, text: `e${i + 1}` }));
    const vi = [
      { from: 1, to: 3, start_ms: 0, end_ms: 3, text: 'v1' },
      { from: 4, to: 4, start_ms: 3, end_ms: 4, text: 'v2' },
      { from: 5, to: 6, start_ms: 4, end_ms: 6, text: 'v3' },
      { from: 7, to: 7, start_ms: 6, end_ms: 7, text: 'v4' },
      { from: 8, to: 8, start_ms: 7, end_ms: 8, text: 'v5' },
      { from: 9, to: 10, start_ms: 8, end_ms: 10, text: 'v6' },
    ];
    const ctx = buildContext(src, vi);
    expect(ctx).toHaveLength(5);
    expect(ctx[0]).toEqual({ from: 4, to: 4, en: 'e4', vi: 'v2' });
    expect(ctx[4]).toEqual({ from: 9, to: 10, en: 'e9 e10', vi: 'v6' });
  });
});
