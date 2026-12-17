import { describe, expect, it } from 'vitest';
import { CHUNK_TARGET, CHUNK_WINDOW, splitChunks, type SourceLine } from '../src';

/** Tạo N dòng giả lập; khoảng lặng giữa dòng i và i+1 lấy từ hàm `gap`. */
function makeLines(n: number, gap: (i: number) => number): SourceLine[] {
  const out: SourceLine[] = [];
  let t = 0;
  for (let i = 1; i <= n; i++) {
    out.push({ n: i, start_ms: t, end_ms: t + 2000, text: `line ${i}` });
    t += 2000 + gap(i);
  }
  return out;
}

// Khoảng lặng giả ngẫu nhiên nhưng cố định.
const pseudoGap = (i: number) => ((i * 7919) % 97) * 10;

describe('splitChunks', () => {
  it('phủ hết dòng, không chồng nhau, đánh số từ 0', () => {
    const lines = makeLines(523, pseudoGap);
    const chunks = splitChunks(lines);
    expect(chunks.length).toBeGreaterThan(1);
    let expectFrom = 1;
    chunks.forEach((c, i) => {
      expect(c.index).toBe(i);
      expect(c.from).toBe(expectFrom);
      expect(c.lines.map((l) => l.n)).toEqual(Array.from({ length: c.to - c.from + 1 }, (_, k) => c.from + k));
      expectFrom = c.to + 1;
    });
    expect(expectFrom).toBe(524);
    for (const c of chunks.slice(0, -1)) {
      expect(c.lines.length).toBeGreaterThanOrEqual(CHUNK_TARGET - CHUNK_WINDOW);
      expect(c.lines.length).toBeLessThanOrEqual(CHUNK_TARGET + CHUNK_WINDOW);
    }
    expect(chunks.at(-1)!.lines.length).toBeLessThanOrEqual(CHUNK_TARGET + CHUNK_WINDOW);
  });

  it('cắt tại khoảng lặng lớn nhất trong cửa sổ', () => {
    // Khoảng lặng lớn nhất sau dòng 62 (trong cửa sổ 55..85); khoảng lặng lớn hơn sau dòng 40 nằm ngoài cửa sổ.
    const lines = makeLines(200, (i) => (i === 62 ? 5000 : i === 40 ? 9000 : 100));
    expect(splitChunks(lines)[0]!.to).toBe(62);
  });

  it('cùng nguồn cho cùng kết quả', () => {
    const lines = makeLines(400, pseudoGap);
    const strip = (cs: ReturnType<typeof splitChunks>) => cs.map(({ index, from, to }) => ({ index, from, to }));
    expect(strip(splitChunks(lines))).toEqual(strip(splitChunks(structuredClone(lines))));
  });

  it('nguồn ngắn ra đúng 1 chunk', () => {
    expect(splitChunks(makeLines(10, pseudoGap))).toHaveLength(1);
    expect(splitChunks(makeLines(CHUNK_TARGET + CHUNK_WINDOW, pseudoGap))).toHaveLength(1);
    expect(splitChunks(makeLines(CHUNK_TARGET + CHUNK_WINDOW + 1, pseudoGap))).toHaveLength(2);
  });

  it('nguồn rỗng ra 0 chunk', () => {
    expect(splitChunks([])).toEqual([]);
  });
});
