// @vitest-environment jsdom
import type { VideoSummary } from '@yt/shared';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VideoList } from '@/components/VideoList';
import { filterVideos } from '@/lib/client/filter';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const v = (video_id: string, title: string, status: VideoSummary['status'] = 'done'): VideoSummary => ({
  video_id,
  title,
  channel: 'Kênh A',
  status,
  updated_at: '2026-12-17T00:00:00Z',
});
const videos = [
  v('aaaaaaaaaaa', 'Learn React in 30 minutes'),
  v('bbbbbbbbbbb', 'Advanced REACT patterns', 'partial'),
  v('ccccccccccc', 'Vue.js crash course'),
  v('ddddddddddd', 'Học tiếng Anh giao tiếp'),
];

afterEach(cleanup);

const titles = () =>
  within(screen.getByRole('list', { name: 'Danh sách video' }))
    .queryAllByRole('heading')
    .map((h) => h.textContent);

describe('VideoList', () => {
  it('hiển thị thumbnail, tiêu đề, kênh và đánh dấu partial', () => {
    render(<VideoList videos={videos} />);
    expect(titles()).toHaveLength(4);
    const imgs = document.querySelectorAll('img');
    expect(imgs[0]!.getAttribute('src')).toBe('https://i.ytimg.com/vi/aaaaaaaaaaa/mqdefault.jpg');
    expect(screen.getAllByText('Kênh A')).toHaveLength(4);
    expect(screen.getAllByText('Dịch chưa hết')).toHaveLength(1);
    expect(screen.getByText('Advanced REACT patterns').closest('a')!.getAttribute('href')).toBe('/watch/bbbbbbbbbbb');
  });

  it('lọc theo tiêu đề không phân biệt hoa thường', () => {
    render(<VideoList videos={videos} />);
    fireEvent.change(screen.getByLabelText('Lọc theo tiêu đề'), { target: { value: 'react' } });
    expect(titles()).toEqual(['Learn React in 30 minutes', 'Advanced REACT patterns']);
    fireEvent.change(screen.getByLabelText('Lọc theo tiêu đề'), { target: { value: 'VUE' } });
    expect(titles()).toEqual(['Vue.js crash course']);
  });

  it('không có kết quả', () => {
    render(<VideoList videos={videos} />);
    fireEvent.change(screen.getByLabelText('Lọc theo tiêu đề'), { target: { value: 'angular' } });
    expect(screen.getByText('Không có video nào khớp.')).toBeTruthy();
  });
});

describe('filterVideos', () => {
  it('từ khóa rỗng giữ nguyên danh sách', () => {
    expect(filterVideos(videos, '  ')).toHaveLength(4);
  });
  it('gõ không dấu vẫn khớp tiêu đề tiếng Việt', () => {
    expect(filterVideos(videos, 'hoc tieng anh').map((x) => x.video_id)).toEqual(['ddddddddddd']);
    expect(filterVideos(videos, 'TIẾNG').map((x) => x.video_id)).toEqual(['ddddddddddd']);
  });
});
