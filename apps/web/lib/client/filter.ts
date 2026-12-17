import type { VideoSummary } from '@yt/shared';

/** Lọc video theo từ khóa trong tiêu đề, không phân biệt hoa thường (và không phân biệt dấu tiếng Việt khi gõ không dấu). */
export function filterVideos<T extends Pick<VideoSummary, 'title'>>(videos: readonly T[], query: string): T[] {
  const fold = (s: string) => s.toLocaleLowerCase('vi').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
  const q = fold(query.trim());
  if (!q) return [...videos];
  const exact = query.trim().toLocaleLowerCase('vi');
  return videos.filter((v) => {
    const t = v.title.toLocaleLowerCase('vi');
    return t.includes(exact) || fold(v.title).includes(q);
  });
}
