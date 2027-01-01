import { describe, expect, it, vi } from 'vitest';
import type { DubJob, DubResult } from '../src/lib/dubber';
import { TranslationManager, type RunningState, type TranslationEvent } from '../src/lib/manager';
import type { RunResult, TranslateJob } from '../src/lib/translator';

const job = (videoId: string): TranslateJob => ({
  videoId,
  title: `Video ${videoId}`,
  channel: null,
  kind: 'manual',
  lang: 'en',
  sourceHash: 'h',
  lines: [],
});

function setup() {
  let stored: RunningState | null = null;
  const events: TranslationEvent[] = [];
  let release!: (r: RunResult) => void;
  const keepAlive = { start: vi.fn(), stop: vi.fn() };
  const run = vi.fn((j: TranslateJob, _m, onProgress: (p: { videoId: string; done: number; total: number }) => void) => {
    onProgress({ videoId: j.videoId, done: 1, total: 4 });
    return new Promise<RunResult>((r) => (release = r));
  });
  const store = { get: async () => stored, set: async (s: RunningState | null) => void (stored = s ? { ...s } : null) };
  const abandon = vi.fn(async () => {});
  let releaseDub!: (r: DubResult) => void;
  const runDubbing = vi.fn((j: DubJob, onProgress: (p: { videoId: string; done: number; total: number }) => void) => {
    onProgress({ videoId: j.videoId, done: 2, total: 9 });
    return new Promise<DubResult>((r) => (releaseDub = r));
  });
  const m = new TranslationManager({ store, run, runDubbing, keepAlive, emit: (e) => events.push(e), abandon });
  return { m, runDubbing, finishDub: (r: DubResult) => releaseDub(r), run, events, keepAlive, abandon, getStored: () => stored, setStored: (s: RunningState) => (stored = s), finish: (r: RunResult) => release(r) };
}

describe('TranslationManager', () => {
  it('từ chối lượt thứ hai khi đang dịch', async () => {
    const s = setup();
    expect(s.m.start(job('A'), 'translate')).toEqual({ ok: true });
    const second = s.m.start(job('B'), 'translate');
    expect(second.ok).toBe(false);
    expect(!second.ok && second.error).toMatch(/Đang có lượt dịch khác.*Video A.*1\/4/);
    expect(s.run).toHaveBeenCalledTimes(1);
  });

  it('lưu trạng thái vào session store, bật/tắt keep-alive, phát sự kiện', async () => {
    const s = setup();
    s.m.start(job('A'), 'translate');
    await Promise.resolve();
    expect(s.getStored()).toMatchObject({ videoId: 'A', done: 1, total: 4 });
    expect(s.keepAlive.start).toHaveBeenCalled();
    s.finish({ videoId: 'A', status: 'done', total: 4 });
    await s.m.idle();
    expect(s.getStored()).toBeNull();
    expect(s.keepAlive.stop).toHaveBeenCalled();
    expect(s.events.map((e) => e.type)).toEqual(['translate:progress', 'translate:finished']);
    expect(s.m.start(job('B'), 'translate')).toEqual({ ok: true });
  });

  it('lượt dịch ném lỗi vẫn giải phóng khóa', async () => {
    const s = setup();
    s.run.mockImplementationOnce(async () => {
      throw new Error('boom');
    });
    s.m.start(job('A'), 'translate');
    const r = await s.m.idle();
    expect(r).toMatchObject({ status: 'partial', error: 'boom' });
    expect(s.m.state).toBeNull();
  });

  it('recover: trạng thái cũ sau khi service worker khởi động lại -> báo partial', async () => {
    const s = setup();
    s.setStored({ videoId: 'A', title: 't', done: 2, total: 5, startedAt: 0 });
    await s.m.recover();
    expect(s.abandon).toHaveBeenCalledWith('A', expect.stringContaining('2/5'), 'translate');
    expect(s.getStored()).toBeNull();
    expect(s.events[0]).toMatchObject({ type: 'translate:finished', videoId: 'A', status: 'partial' });
  });

  const dub = (videoId: string): DubJob => ({ videoId, title: `Video ${videoId}`, voice: 'Hải Đăng' });

  it('đang tạo lời lồng tiếng thì từ chối dịch, xong thì dịch được', async () => {
    const s = setup();
    expect(s.m.startDubbing(dub('A'))).toEqual({ ok: true });
    await Promise.resolve();
    expect(s.getStored()).toMatchObject({ kind: 'dubbing', videoId: 'A', done: 2, total: 9 });
    const r = s.m.start(job('B'), 'translate');
    expect(!r.ok && r.error).toMatch(/lồng tiếng.*Video A.*2\/9/);
    expect(s.run).not.toHaveBeenCalled();
    s.finishDub({ videoId: 'A', total: 9 });
    await s.m.idle();
    expect(s.events.map((e) => e.type)).toEqual(['dubbing:progress', 'dubbing:finished']);
    expect(s.m.start(job('B'), 'translate')).toEqual({ ok: true });
  });

  it('đang dịch thì từ chối tạo lời lồng tiếng', () => {
    const s = setup();
    s.m.start(job('A'), 'translate');
    expect(s.m.startDubbing(dub('B')).ok).toBe(false);
    expect(s.runDubbing).not.toHaveBeenCalled();
  });

  it('recover lượt lồng tiếng bị gián đoạn', async () => {
    const s = setup();
    s.setStored({ kind: 'dubbing', videoId: 'A', title: 't', done: 2, total: 5, startedAt: 0 });
    await s.m.recover();
    expect(s.abandon).toHaveBeenCalledWith('A', expect.stringContaining('2/5'), 'dubbing');
    expect(s.events[0]).toMatchObject({ type: 'dubbing:finished', videoId: 'A' });
  });
});
