import { describe, expect, it } from 'vitest';
import { buildDubContext, buildScriptPrompt, parseScript, type Cue } from '../src';

const S: Cue[] = [0, 1, 2, 3, 4].map((i) => ({ start_ms: i * 3000, end_ms: i * 3000 + (i === 4 ? 200 : 3000), text: `Sentence ${i + 1}.` }));
const answer = (ns: number[]) => ns.map((n) => `[${n}] Câu ${n}.`).join('\n');

describe('buildScriptPrompt', () => {
  it('kèm số ký tự tối đa theo thời lượng, tối thiểu 15', () => {
    const p = buildScriptPrompt('T', S);
    expect(p).toContain('[1] (tối đa 60 ký tự) Sentence 1.');
    expect(p).toContain('[5] (tối đa 15 ký tự) Sentence 5.');
    expect(p).toContain('xưng "tôi"');
    expect(p).not.toContain('NGỮ CẢNH');
  });
  it('kèm vài câu cuối của phần trước', () => {
    const vi = S.map((s, i) => ({ ...s, text: `Câu ${i + 1}.` }));
    const p = buildScriptPrompt('T', S, buildDubContext(S, vi));
    expect(p).toContain('Sentence 3. => Câu 3.');
    expect(p).toContain('Sentence 5. => Câu 5.');
    expect(p).not.toContain('Sentence 2. => ');
  });
});

describe('parseScript', () => {
  it('mỗi mục nhận khoảng thời gian của câu cùng số', () => {
    const r = parseScript(S, '```\n' + answer([1, 2, 3, 4, 5]) + '\n```');
    expect(r.ok && r.script[2]).toEqual({ start_ms: 6000, end_ms: 9000, text: 'Câu 3.' });
  });
  it.each([
    ['thiếu mục', answer([1, 2, 4, 5])],
    ['lặp mục', answer([1, 2, 3, 3, 4, 5])],
    ['mục lạ', answer([1, 2, 3, 4, 5, 6])],
    ['mục rỗng', `${answer([1, 2, 4, 5])}\n[3] `],
  ])('từ chối khi %s', (_, text) => {
    expect(parseScript(S, text).ok).toBe(false);
  });
  it('chấp nhận mục vượt số ký tự tối đa', () => {
    expect(parseScript(S, answer([1, 2, 3, 4]) + `\n[5] ${'dài '.repeat(50)}`).ok).toBe(true);
  });
  it('bỏ ký hiệu đổi người nói', () => {
    const r = parseScript(S, `${answer([1, 2, 3, 4])}\n[5] Từng đọc. >> Đúng vậy.`);
    expect(r.ok && r.script[4]!.text).toBe('Từng đọc. Đúng vậy.');
  });
  it('đổi dấu ba chấm ở cuối thành dấu chấm', () => {
    const r = parseScript(S, `${answer([1, 2, 3])}\n[4] Rồi thì...\n[5] À…`);
    expect(r.ok && r.script.slice(3).map((c) => c.text)).toEqual(['Rồi thì.', 'À.']);
  });
});
