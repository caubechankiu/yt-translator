// @vitest-environment jsdom
import type { DubbingDetail, DubPartInfo, VideoDetail } from '@yt/shared';
import { describe, expect, it, vi } from 'vitest';
import type { RunningState } from '../src/lib/manager';
import { Controls } from '../src/yt/controls';
import { deriveDubUi, retranslateConfirm, shouldPoll, type DubUiInput } from '../src/yt/dub-ui';

const video = (status: VideoDetail['status']) => ({ status }) as VideoDetail;
const dubbing = (scripts: number, audios: number, over: Partial<DubbingDetail> = {}): DubbingDetail => ({
  video_id: 'A', source_hash: 'h', total_parts: 10, voice: 'Hải Đăng', status: 'processing', last_error: null,
  parts: Array.from({ length: scripts }, (_, i) => ({ part_index: i, has_script: true, has_audio: i < audios }) as DubPartInfo),
  ...over,
});
const running: RunningState = { kind: 'dubbing', videoId: 'A', title: 't', done: 5, total: 10, startedAt: 0 };
const derive = (over: Partial<DubUiInput> = {}) =>
  deriveDubUi({ videoId: 'A', video: video('done'), dubbing: null, running: null, synthesizing: false, voice: 'Hải Đăng', ...over });

describe('deriveDubUi', () => {
  it('video chưa done thì không có nút nào', () => {
    for (const v of [null, undefined, video('partial'), video('translating')]) expect(derive({ video: v })).toBeNull();
    expect(derive({ dubbing: undefined })).toBeNull();
  });
  it('chưa có lồng tiếng', () => {
    expect(derive()).toMatchObject({ start: 'create', canToggle: false, canDelete: false });
  });
  it('partial: làm tiếp, kèm lý do dừng', () => {
    expect(derive({ dubbing: dubbing(3, 2, { status: 'partial', last_error: 'hết giới hạn' }) })).toMatchObject({
      start: 'resume', error: 'hết giới hạn', canToggle: true, canDelete: true,
    });
  });
  it('processing nhưng không có gì đang chạy: làm tiếp', () => {
    expect(derive({ dubbing: dubbing(10, 3) })!.start).toBe('resume');
    expect(derive({ dubbing: dubbing(10, 3), synthesizing: true })!.start).toBeNull();
  });
  it('đang tạo: tiến độ lời và giọng', () => {
    expect(derive({ dubbing: dubbing(5, 3), running })).toMatchObject({ start: null, progress: 'lời 5/10, giọng 3/10', canToggle: true, canDelete: false });
  });
  it('đã xong: bật/tắt, xóa; giọng khác thì cho tạo lại', () => {
    const d = dubbing(10, 10, { status: 'done' });
    expect(derive({ dubbing: d })).toEqual({ start: null, progress: undefined, error: undefined, canToggle: true, revoice: null, canDelete: true });
    expect(derive({ dubbing: d, voice: 'Mai Anh' })!.revoice).toBe('Mai Anh');
  });
  it('chỉ hỏi lại định kỳ khi đang tạo', () => {
    expect(shouldPoll({ videoId: 'A', running, synthesizing: false })).toBe(true);
    expect(shouldPoll({ videoId: 'B', running, synthesizing: false })).toBe(false);
    expect(shouldPoll({ videoId: 'B', running: null, synthesizing: true })).toBe(true);
  });
  it('hộp xác nhận dịch lại nhắc đến lồng tiếng khi có', () => {
    expect(retranslateConfirm(true)).toMatch(/phụ đề và lồng tiếng/);
    expect(retranslateConfirm(false)).not.toMatch(/lồng tiếng/);
  });
});

describe('Controls – lồng tiếng', () => {
  const setup = () => {
    const h = {
      onAction: vi.fn(), onToggleOverlay: vi.fn(), onOpenOptions: vi.fn(),
      onDubStart: vi.fn(), onDubToggle: vi.fn(), onDubDelete: vi.fn(),
    };
    document.body.innerHTML = '<div id="above-the-fold"><div id="title"></div></div>';
    const c = new Controls(h);
    c.mount();
    const root = document.getElementById('yt-vi-controls')!.shadowRoot!;
    const buttons = () =>
      [...root.querySelectorAll<HTMLButtonElement>('.dub button')].filter((b) => !b.closest('.hidden')).map((b) => b.textContent);
    return { h, c, root, buttons };
  };
  it('hiện đúng nút theo trạng thái', () => {
    const { c, buttons } = setup();
    const play = { enabled: false, blocked: false };
    c.renderDub(null, play, false);
    expect(buttons()).toEqual([]);
    c.renderDub(derive(), play, false);
    expect(buttons()).toEqual(['Lồng tiếng']);
    const d = dubbing(10, 10, { status: 'done' });
    c.renderDub(derive({ dubbing: d, voice: 'Mai Anh' }), { ...play, enabled: true }, false);
    expect(buttons()).toEqual(['Tắt lồng tiếng', 'Tạo lại bằng giọng Mai Anh', 'Xóa lồng tiếng']);
    c.renderDub(derive({ dubbing: d }), { enabled: true, blocked: true }, false);
    expect(buttons()).toContain('Bấm để bật lồng tiếng');
  });
  it('bấm nút gọi đúng thao tác, đang bận thì khóa nút', () => {
    const { c, h, root } = setup();
    c.renderDub(derive(), { enabled: false, blocked: false }, false);
    const start = root.querySelector<HTMLButtonElement>('.dub-start')!;
    start.click();
    expect(h.onDubStart).toHaveBeenCalledWith('continue');
    c.renderDub(derive(), { enabled: false, blocked: false }, true);
    expect(start.disabled).toBe(true);
  });
});
