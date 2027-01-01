import { describe, expect, it } from 'vitest';
import { endsSentence, linesToWords, planParts, wordRangeMs, type SourceLine } from '../src';

/** `count` dòng, mỗi dòng 4 từ, 2 giây; `edit` cho phép đổi chữ hoặc thời gian. */
const make = (count: number, edit: (l: SourceLine) => Partial<SourceLine> = () => ({})): SourceLine[] =>
  Array.from({ length: count }, (_, i) => {
    const l = { n: i + 1, start_ms: i * 2000, end_ms: i * 2000 + 2000, text: `aa${i} bb${i} cc${i} dd${i}` };
    return { ...l, ...edit(l) };
  });

describe('linesToWords', () => {
  it('nội suy mốc của câu bắt đầu giữa dòng', () => {
    const text = 'engineering. And when you see agents';
    const words = linesToWords([{ n: 1, start_ms: 10_000, end_ms: 13_600, text }]);
    const and = words.find((w) => w.text === 'And')!;
    expect(and.start_ms).toBe(10_000 + 100 * text.indexOf('And'));
    expect(words.map((w) => w.text).join(' ')).toBe(text);
  });
  it('không để mốc đi lùi khi các dòng chồng nhau', () => {
    const words = linesToWords([
      { n: 1, start_ms: 0, end_ms: 4000, text: 'a b c d' },
      { n: 2, start_ms: 1000, end_ms: 5000, text: 'e f' },
    ]);
    const starts = words.map((w) => w.start_ms);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
  });
  it('bỏ dòng rỗng', () => {
    expect(linesToWords([{ n: 1, start_ms: 0, end_ms: 1, text: '  ' }])).toEqual([]);
  });
});

describe('endsSentence', () => {
  it.each([['end.', true], ['why?"', true], ['Mr.', false], ['wait...', false], ['3.5', false], ['and', false]])('%s', (w, want) => {
    expect(endsSentence(w)).toBe(want);
  });
});

describe('planParts', () => {
  const covers = (lines: SourceLine[]) => {
    const words = linesToWords(lines);
    const parts = planParts(words);
    expect(parts[0]!.word_from).toBe(0);
    expect(parts.at(-1)!.word_to).toBe(words.length);
    parts.slice(1).forEach((p, i) => expect(p.word_from).toBe(parts[i]!.word_to));
    expect(planParts(linesToWords(lines))).toEqual(parts);
    return { words, parts };
  };

  it('có dấu câu: cắt ngay sau chỗ kết thúc câu gần mục tiêu nhất, kể cả giữa dòng', () => {
    const { words, parts } = covers(
      make(200, (l) => (l.n === 60 || l.n === 72 ? { text: `x${l.n} end${l.n}. Next${l.n} y${l.n}` } : {})),
    );
    expect(parts[0]!.cut).toBe('sentence');
    expect(words[parts[0]!.word_to - 1]!.text).toBe('end72.');
    expect(words[parts[1]!.word_from]!.text).toBe('Next72');
  });
  it('không có dấu câu: cắt tại khoảng lặng lớn nhất', () => {
    const { words, parts } = covers(make(200, (l) => (l.n === 64 ? { end_ms: l.start_ms + 500 } : {})));
    expect(parts[0]!.cut).toBe('gap');
    expect(words[parts[0]!.word_to - 1]!.line).toBe(63);
  });
  it('phần cuối gộp khi còn không quá 85 dòng', () => {
    expect(covers(make(85)).parts).toHaveLength(1);
    expect(covers(make(86)).parts).toHaveLength(2);
    expect(planParts([])).toEqual([]);
  });
  it('hai phần liền nhau có chung mốc ranh giới', () => {
    const { words, parts } = covers(make(200));
    const [a, b] = parts.map((p) => wordRangeMs(words, p.word_from, p.word_to));
    expect(a!.end_ms).toBe(b!.start_ms);
    const last = parts.at(-1)!;
    expect(wordRangeMs(words, last.word_from, last.word_to).end_ms).toBe(400_000);
  });
});
