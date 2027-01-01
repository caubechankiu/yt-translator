// @vitest-environment jsdom
import type { DubbingDetail } from '@yt/shared';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Viewer } from '@/components/Viewer';

const s = { t: 1, volume: 100 };
vi.mock('@/lib/client/yt-iframe', () => ({
  playerErrorMessage: () => '',
  loadYouTubeApi: async () => ({
    Player: class {
      getCurrentTime = () => s.t;
      getPlayerState = () => 1;
      getPlaybackRate = () => 1;
      getVolume = () => s.volume;
      setVolume = (v: number) => void (s.volume = v);
      isMuted = () => false;
      destroy() {}
    },
  }),
}));
vi.mock('@/lib/client/api', () => ({ fetchDubAudio: async () => new Blob(['x']) }));

const cues = [{ start_ms: 0, end_ms: 60_000, text: 'phụ đề thường' }];
const dubbing = (audio: number, total: number): DubbingDetail => ({
  video_id: 'a', source_hash: 'h', total_parts: total, voice: 'x', status: audio === total ? 'done' : 'partial', last_error: null,
  parts: Array.from({ length: total }, (_, i) => ({
    part_index: i, word_from: i, word_to: i + 1, start_ms: i * 10_000, end_ms: i * 10_000 + 10_000,
    has_script: true, has_audio: i < audio, script_rev: `r${i}`,
    cues: i < audio ? [{ start_ms: i * 10_000, end_ms: i * 10_000 + 9000, text: `lồng tiếng ${i}` }] : [],
  })),
});
const tick = (ms = 1000) =>
  act(async () => {
    for (let i = 0; i < ms; i += 150) {
      s.t += 0.15;
      await vi.advanceTimersByTimeAsync(150);
    }
  });

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(s, { t: 1, volume: 100 });
  localStorage.clear();
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => {};
  const paused = new WeakMap<object, boolean>();
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(function (this: object) {
    return paused.get(this) ?? true;
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: object) {
    paused.set(this, false);
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: object) {
    paused.set(this, true);
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Viewer – lồng tiếng', () => {
  it('không có lồng tiếng: không có nút, phụ đề như cũ', async () => {
    render(<Viewer videoId="a" cues={cues} />);
    await tick();
    expect(screen.queryByText(/lồng tiếng/i)).toBeNull();
    expect(screen.getByText('phụ đề thường')).toBeTruthy();
  });
  it('bật: hiện câu lồng tiếng thay phụ đề, nhớ lựa chọn; tắt: trở lại như cũ', async () => {
    const { container } = render(<Viewer videoId="a" cues={cues} dubbing={dubbing(2, 2)} />);
    await tick();
    const button = screen.getByRole('button', { name: 'Bật lồng tiếng' });
    expect(container.querySelector('.frame')!.contains(button)).toBe(false);
    expect(container.querySelector('.viewer')!.contains(button)).toBe(true); // còn dùng được khi toàn màn hình
    fireEvent.click(button);
    await tick();
    expect(screen.getByText('lồng tiếng 0')).toBeTruthy();
    expect(screen.queryByText('phụ đề thường')).toBeNull();
    expect(s.volume).toBe(15);
    expect(localStorage.getItem('yt-vi-dubbing')).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Tắt lồng tiếng' }));
    await tick(300);
    expect(screen.getByText('phụ đề thường')).toBeTruthy();
    expect(s.volume).toBe(100);
  });
  it('có một phần: báo chưa đủ, đoạn thiếu dùng phụ đề thường, không có nút tạo tiếp', async () => {
    localStorage.setItem('yt-vi-dubbing', '1');
    render(<Viewer videoId="a" cues={cues} dubbing={dubbing(1, 2)} />);
    await tick();
    expect(screen.getByText('Lồng tiếng chưa đủ (1/2 phần)')).toBeTruthy();
    expect(screen.getByText('lồng tiếng 0')).toBeTruthy();
    s.t = 12;
    await tick(600);
    expect(screen.getByText('phụ đề thường')).toBeTruthy();
    expect(s.volume).toBe(100);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Tắt lồng tiếng', '⛶']);
  });
  it('chưa phần nào có audio thì không có nút', () => {
    render(<Viewer videoId="a" cues={cues} dubbing={dubbing(0, 2)} />);
    expect(screen.queryByText(/lồng tiếng/i)).toBeNull();
  });
});
