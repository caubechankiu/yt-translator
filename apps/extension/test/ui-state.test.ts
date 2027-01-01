import type { VideoDetail } from '@yt/shared';
import { describe, expect, it } from 'vitest';
import { deriveUi } from '../src/yt/ui-state';

const ok = { ok: true as const, kind: 'manual' as const, track: { languageCode: 'en', baseUrl: '' } };
const video = (status: VideoDetail['status'], extra: Partial<VideoDetail> = {}): VideoDetail => ({
  video_id: 'A',
  title: 't',
  channel: null,
  status,
  updated_at: '',
  source_kind: 'manual',
  source_hash: 'h',
  total_chunks: 10,
  last_error: null,
  chunk_indexes: [0, 1, 2],
  cues: [],
  contexts: {},
  ...extra,
});

describe('deriveUi', () => {
  it('video chưa dịch -> "Dịch"', () => {
    expect(deriveUi({ videoId: 'A', selection: ok, video: null, running: null })).toEqual({ kind: 'action', action: 'translate' });
  });
  it('video done -> "Dịch lại"', () => {
    expect(deriveUi({ videoId: 'A', selection: ok, video: video('done'), running: null })).toMatchObject({ action: 'retranslate' });
  });
  it('video partial -> "Dịch" kèm lỗi lần trước', () => {
    expect(
      deriveUi({ videoId: 'A', selection: ok, video: video('partial', { last_error: 'Chunk 4/10: captcha' }), running: null }),
    ).toEqual({ kind: 'action', action: 'translate', note: 'Đã dịch 3/10 chunk', error: 'Chunk 4/10: captcha' });
  });
  it('video bị bỏ qua -> lý do, không có nút', () => {
    expect(deriveUi({ videoId: 'A', selection: { ok: false, reason: 'has_vi_manual' }, video: null, running: null })).toEqual({
      kind: 'skip',
      message: 'Video đã có phụ đề tiếng Việt',
    });
    expect(deriveUi({ videoId: 'A', selection: { ok: false, reason: 'no_en' }, video: undefined, running: null })).toMatchObject({
      kind: 'skip',
    });
  });
  it('đang dịch video này -> tiến độ x/y', () => {
    const running = { videoId: 'A', title: 't', done: 3, total: 10, startedAt: 0 };
    expect(deriveUi({ videoId: 'A', selection: ok, video: video('translating'), running })).toEqual({ kind: 'running', done: 3, total: 10 });
  });
  it('đang dịch video khác -> vẫn có nút, kèm ghi chú', () => {
    const running = { videoId: 'B', title: 't', done: 1, total: 4, startedAt: 0 };
    expect(deriveUi({ videoId: 'A', selection: ok, video: null, running })).toMatchObject({
      kind: 'action',
      note: 'Đang dịch video khác (1/4)',
    });
  });
  it('translating nhưng không có lượt dịch nào chạy -> "Dịch" để dịch tiếp', () => {
    expect(deriveUi({ videoId: 'A', selection: ok, video: video('translating'), running: null })).toMatchObject({
      action: 'translate',
      note: expect.stringContaining('gián đoạn'),
    });
  });
  it('đang tải / lỗi backend', () => {
    expect(deriveUi({ videoId: 'A', selection: null, video: undefined, running: null })).toEqual({ kind: 'loading' });
    expect(deriveUi({ videoId: 'A', selection: ok, video: undefined, running: null, localError: 'API key sai' })).toMatchObject({
      kind: 'error',
    });
  });
  it('đang tạo lồng tiếng: video này vẫn là "Dịch lại", video khác có ghi chú', () => {
    const running = { kind: 'dubbing' as const, videoId: 'A', title: 't', done: 1, total: 4, startedAt: 0 };
    expect(deriveUi({ videoId: 'A', selection: ok, video: video('done'), running })).toEqual({ kind: 'action', action: 'retranslate' });
    expect(deriveUi({ videoId: 'B', selection: ok, video: null, running })).toMatchObject({
      kind: 'action',
      note: 'Đang tạo lồng tiếng cho video khác (1/4)',
    });
  });
});
