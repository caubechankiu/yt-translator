import { describe, expect, it } from 'vitest';
import { buildPrompt, type ContextEntry, type SourceLine } from '../src';

const lines: SourceLine[] = [
  { n: 141, start_ms: 100000, end_ms: 102300, text: "so what we're gonna" },
  { n: 142, start_ms: 102300, end_ms: 104000, text: 'do today is basically' },
];

describe('buildPrompt', () => {
  it('manual – chunk 0 (không có ngữ cảnh)', () => {
    const p = buildPrompt({ title: 'Learn React', kind: 'manual', lines });
    expect(p).not.toContain('NGỮ CẢNH');
    expect(p).toMatchSnapshot();
  });

  it('manual – chunk k > 0 (có ngữ cảnh)', () => {
    const context: ContextEntry[] = [{ from: 140, to: 140, en: 'Hi there.', vi: 'Xin chào.' }];
    const p = buildPrompt({ title: 'Learn React', kind: 'manual', lines, context });
    expect(p).toContain('[140] Hi there. => Xin chào.');
    expect(p).toMatchSnapshot();
  });

  it('asr – chunk 0 kèm thời lượng mỗi dòng', () => {
    const p = buildPrompt({ title: 'Learn React', kind: 'asr', lines });
    expect(p).toContain("[141] (2.3s) so what we're gonna");
    expect(p).toMatchSnapshot();
  });

  it('asr – chunk k > 0 có ngữ cảnh theo khoảng', () => {
    const context: ContextEntry[] = [{ from: 136, to: 140, en: 'okay so let us start', vi: 'Được rồi, bắt đầu nhé.' }];
    const p = buildPrompt({ title: 'Learn React', kind: 'asr', lines, context });
    expect(p).toContain('[136-140] okay so let us start => Được rồi, bắt đầu nhé.');
    expect(p).toMatchSnapshot();
  });
});
