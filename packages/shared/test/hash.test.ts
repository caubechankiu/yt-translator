import { describe, expect, it } from 'vitest';
import { computeSourceHash, type SourceLine } from '../src';

const lines: SourceLine[] = [
  { n: 1, start_ms: 0, end_ms: 1000, text: 'hello' },
  { n: 2, start_ms: 1000, end_ms: 2000, text: 'world' },
];

describe('computeSourceHash', () => {
  it('cùng nguồn cùng mã', async () => {
    const a = await computeSourceHash('en', 'asr', lines);
    const b = await computeSourceHash('en', 'asr', structuredClone(lines));
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it('khác nguồn khác mã', async () => {
    const base = await computeSourceHash('en', 'asr', lines);
    expect(await computeSourceHash('en', 'manual', lines)).not.toBe(base);
    expect(await computeSourceHash('en-GB', 'asr', lines)).not.toBe(base);
    expect(await computeSourceHash('en', 'asr', [lines[0]!, { ...lines[1]!, text: 'world!' }])).not.toBe(base);
    expect(await computeSourceHash('en', 'asr', [lines[0]!, { ...lines[1]!, end_ms: 2100 }])).not.toBe(base);
  });
});
