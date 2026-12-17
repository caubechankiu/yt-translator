import type { SourceLine } from './types';

export const CHUNK_TARGET = 70;
export const CHUNK_WINDOW = 15;

export interface Chunk {
  index: number;
  /** Số thứ tự dòng nguồn đầu (bao gồm). */
  from: number;
  /** Số thứ tự dòng nguồn cuối (bao gồm). */
  to: number;
  lines: SourceLine[];
}

/**
 * Chia dòng nguồn thành các chunk liên tiếp. Mỗi điểm cắt là khoảng lặng lớn nhất
 * (`start[i+1] - end[i]`) với kích thước chunk trong [T-W, T+W]. Phần còn lại không
 * vượt quá T+W dòng thì gộp vào chunk cuối. Kết quả chỉ phụ thuộc vào `lines`.
 */
export function splitChunks(
  lines: SourceLine[],
  target = CHUNK_TARGET,
  window = CHUNK_WINDOW,
): Chunk[] {
  const chunks: Chunk[] = [];
  const n = lines.length;
  if (n === 0) return chunks;
  let start = 0;
  const push = (s: number, e: number) => {
    const part = lines.slice(s, e + 1);
    chunks.push({ index: chunks.length, from: part[0]!.n, to: part[part.length - 1]!.n, lines: part });
  };
  while (n - start > target + window) {
    let bestEnd = -1;
    let bestGap = -Infinity;
    let bestDist = Infinity;
    for (let size = target - window; size <= target + window; size++) {
      const i = start + size - 1;
      const gap = lines[i + 1]!.start_ms - lines[i]!.end_ms;
      const dist = Math.abs(size - target);
      if (gap > bestGap || (gap === bestGap && dist < bestDist)) {
        bestGap = gap;
        bestDist = dist;
        bestEnd = i;
      }
    }
    push(start, bestEnd);
    start = bestEnd + 1;
  }
  push(start, n - 1);
  return chunks;
}
