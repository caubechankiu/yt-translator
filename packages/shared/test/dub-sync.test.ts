import { describe, expect, it } from 'vitest';
import { DUB_DUCK_GAIN, OriginalVolume, decideDubSync, type DubSyncInput, type DubSyncPart } from '../src';

const cue = (start_ms: number, end_ms: number) => ({ start_ms, end_ms, text: `${start_ms}` });
const parts: DubSyncPart[] = [
  { part_index: 0, start_ms: 0, end_ms: 20_000, has_audio: true, cues: [cue(0, 5000), cue(6000, 10_000), cue(14_000, 19_500)] },
  { part_index: 1, start_ms: 20_000, end_ms: 40_000, has_audio: true, cues: [cue(20_200, 39_000)] },
  { part_index: 2, start_ms: 40_000, end_ms: 60_000, has_audio: false, cues: [] },
  { part_index: 3, start_ms: 60_000, end_ms: 80_000, has_audio: true, cues: [cue(60_000, 79_000)] },
];
const at = (video_ms: number, audio: DubSyncInput['audio'] = null, over: Partial<DubSyncInput> = {}) =>
  decideDubSync({ video_ms, playing: true, rate: 1, parts, audio, ...over });

describe('decideDubSync', () => {
  it('chỉ seek khi lệch quá 300 ms', () => {
    expect(at(5000, { part_index: 0, position_ms: 4700 }).seek).toBe(false);
    expect(at(5000, { part_index: 0, position_ms: 4699 }).seek).toBe(true);
  });
  it('tua sang phần khác thì đổi phần và vị trí', () => {
    expect(at(65_000, { part_index: 0, position_ms: 5000 })).toMatchObject({ part_index: 3, position_ms: 5000, seek: true });
  });
  it('tạm dừng hoặc chờ dữ liệu thì dừng audio; tốc độ bám theo video', () => {
    expect(at(1000, null, { playing: false }).play).toBe(false);
    expect(at(1000, null, { rate: 1.5 })).toMatchObject({ play: true, rate: 1.5 });
  });
  it('chuyển phần đúng ranh giới và tải trước phần kế tiếp có audio', () => {
    expect(at(19_999)).toMatchObject({ part_index: 0, preload: 1 });
    expect(at(20_000)).toMatchObject({ part_index: 1, position_ms: 0, preload: 3 });
    expect(at(70_000).preload).toBeNull();
  });
  it('phần thiếu audio: tiếng gốc bình thường, không có câu lồng tiếng', () => {
    expect(at(50_000)).toMatchObject({ part_index: null, play: false, gain: 1, cue: null, preload: 3 });
  });
  it('nhỏ tiếng gốc khi đang đọc và trong khoảng lặng ngắn', () => {
    expect(at(1000).gain).toBe(DUB_DUCK_GAIN);
    expect(at(5500)).toMatchObject({ gain: DUB_DUCK_GAIN, cue: null });
    expect(at(19_900).gain).toBe(DUB_DUCK_GAIN); // khoảng lặng ngắn qua ranh giới phần
  });
  it('khoảng lặng dài: to dần rồi nhỏ lại trước câu kế tiếp', () => {
    const g = [10_000, 10_150, 12_000, 13_850, 14_000].map((t) => at(t).gain);
    expect(g[0]).toBe(DUB_DUCK_GAIN);
    expect(g[1]).toBeCloseTo(0.575);
    expect(g[2]).toBe(1);
    expect(g[3]).toBeCloseTo(0.575);
    expect(g[4]).toBe(DUB_DUCK_GAIN);
  });
});

describe('OriginalVolume', () => {
  it('giữ mức người dùng khi chỉ có trình phát đổi âm lượng', () => {
    const v = new OriginalVolume(0.8);
    let now = 0.8;
    for (const g of [0.15, 0.5, 1, 0.15]) now = v.next(now, g);
    expect(now).toBeCloseTo(0.12);
    expect(v.level).toBe(0.8);
  });
  it('mức người dùng vừa đặt trở thành mức bình thường', () => {
    const v = new OriginalVolume(1);
    v.next(1, 0.15);
    expect(v.next(0.5, 0.15)).toBeCloseTo(0.075);
    expect(v.level).toBe(0.5);
  });
  it('player báo âm lượng chậm một nhịp không bị coi là người dùng chỉnh', () => {
    const v = new OriginalVolume(100, 1);
    v.next(100, 0.15);
    v.next(100, 0.5);
    v.next(15, 1);
    expect(v.level).toBe(100);
  });
});
