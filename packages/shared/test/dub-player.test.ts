import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DubPlayer, type DubAudio, type DubPartInfo } from '../src';

const part = (i: number, over: Partial<DubPartInfo> = {}): DubPartInfo => ({
  part_index: i, word_from: 0, word_to: 1, start_ms: i * 10_000, end_ms: i * 10_000 + 10_000,
  has_script: true, has_audio: true, script_rev: `r${i}`,
  cues: [{ start_ms: i * 10_000, end_ms: i * 10_000 + 9500, text: `câu ${i}` }], ...over,
});

class FakeAudio implements DubAudio {
  currentTime = 0;
  playbackRate = 1;
  preservesPitch = false;
  paused = true;
  released = false;
  static error: string | null = null;
  constructor(readonly id: string) {}
  async play() {
    if (FakeAudio.error) throw Object.assign(new Error('x'), { name: FakeAudio.error });
    this.paused = false;
  }
  pause() {
    this.paused = true;
  }
}

let v: { ms: number; playing: boolean; rate: number; volume: number; ad: boolean };
let now: number;
let audios: FakeAudio[];
let loads: string[];
let fail: boolean;
let player: DubPlayer;
const blocked = vi.fn();

/** Cho video chạy `ms`, gọi tick mỗi 100 ms; audio chạy theo nếu đang phát. */
async function run(ms = 100) {
  for (let t = 0; t < ms; t += 100) {
    now += 100;
    if (v.playing) v.ms += 100 * v.rate;
    for (const a of audios) if (!a.paused) a.currentTime += 0.1 * a.playbackRate;
    player.tick();
    await new Promise((r) => setTimeout(r, 0));
  }
}
const active = () => audios.filter((a) => !a.paused);

beforeEach(() => {
  v = { ms: 0, playing: true, rate: 1, volume: 0.8, ad: false };
  now = 0;
  audios = [];
  loads = [];
  fail = false;
  FakeAudio.error = null;
  blocked.mockReset();
  player = new DubPlayer({
    video: {
      timeMs: () => v.ms, playing: () => v.playing, rate: () => v.rate, suspended: () => v.ad,
      getVolume: () => v.volume, setVolume: (x) => void (v.volume = x),
    },
    loadAudio: async (p) => {
      loads.push(p.script_rev!);
      if (fail) throw new Error('mạng');
      return new Blob([p.script_rev!]);
    },
    createAudio: () => {
      const a = new FakeAudio(loads[audios.length]!);
      audios.push(a);
      return a;
    },
    releaseAudio: (a) => void ((a as FakeAudio).released = true),
    onBlockedChange: blocked,
    now: () => now,
  });
  player.setParts([part(0), part(1), part(2), part(3, { has_audio: false, cues: [] })]);
});

describe('DubPlayer', () => {
  it('tắt thì không tải gì và không đổi âm lượng', async () => {
    await run(500);
    expect(loads).toEqual([]);
    expect(v.volume).toBe(0.8);
  });
  it('bật: phát đúng vị trí, giảm tiếng gốc, hiện câu đang đọc, tải trước phần kế', async () => {
    v.ms = 3000;
    player.setEnabled(true);
    expect(player.display).toBeNull(); // chưa tải xong: vẫn là phụ đề thường
    await run(500);
    expect(loads.sort()).toEqual(['r0', 'r1']);
    expect(active()).toHaveLength(1);
    expect(active()[0]!.currentTime).toBeCloseTo(v.ms / 1000, 0);
    expect(active()[0]!.preservesPitch).toBe(true);
    expect(v.volume).toBeCloseTo(0.12);
    expect(player.display?.cue?.text).toBe('câu 0');
  });
  it('chuyển phần liền mạch bằng audio đã tải trước', async () => {
    v.ms = 9000;
    player.setEnabled(true);
    await run(800);
    const before = loads.length;
    await run(500);
    expect(v.ms).toBeGreaterThan(10_000);
    expect(active()).toHaveLength(1);
    expect(active()[0]!.currentTime).toBeLessThan(1);
    expect(player.display?.cue?.text).toBe('câu 1');
    expect(loads.length - before).toBeLessThanOrEqual(1); // chỉ tải trước phần 2
    expect(audios.find((a) => a.id === 'r0')!.released).toBe(true);
  });
  it('tạm dừng, tua và đổi tốc độ', async () => {
    player.setEnabled(true);
    await run(500);
    v.playing = false;
    await run();
    expect(active()).toHaveLength(0);
    v.playing = true;
    v.ms = 7000;
    v.rate = 1.5;
    await run(200);
    expect(active()[0]!.playbackRate).toBe(1.5);
    expect(Math.abs(active()[0]!.currentTime * 1000 - v.ms)).toBeLessThan(300);
  });
  it('video báo đang phát nhưng đứng hình thì dừng theo', async () => {
    player.setEnabled(true);
    await run(500);
    const frozen = v.ms;
    for (let i = 0; i < 6; i++) {
      await run();
      v.ms = frozen;
    }
    v.ms = frozen;
    v.playing = true;
    const rate = v.rate;
    v.rate = 0; // thời gian không tăng nữa
    await run(600);
    expect(active()).toHaveLength(0);
    v.rate = rate;
    await run(200);
    expect(active()).toHaveLength(1);
  });
  it('phần chưa có audio: tiếng gốc và phụ đề thường; có audio thì dùng được ngay', async () => {
    v.ms = 31_000;
    player.setEnabled(true);
    await run(300);
    expect(player.display).toBeNull();
    expect(v.volume).toBe(0.8);
    player.setParts([part(0), part(1), part(2), part(3)]);
    await run(300);
    expect(player.display?.cue?.text).toBe('câu 3');
  });
  it('quảng cáo: dừng giọng Việt, trả âm lượng, rồi tiếp tục đúng chỗ', async () => {
    player.setEnabled(true);
    await run(500);
    v.ad = true;
    await run(300);
    expect(active()).toHaveLength(0);
    expect(v.volume).toBe(0.8);
    v.ad = false;
    await run(200);
    expect(active()).toHaveLength(1);
    expect(v.volume).toBeCloseTo(0.12);
  });
  it('người dùng chỉnh âm lượng, rồi tắt: trả về mức mới', async () => {
    player.setEnabled(true);
    await run(500);
    v.volume = 0.5;
    await run(200);
    expect(v.volume).toBeCloseTo(0.075);
    player.setEnabled(false);
    expect(v.volume).toBe(0.5);
    expect(active()).toHaveLength(0);
    expect(player.display).toBeNull();
  });
  it('chuyển video: khôi phục tiếng gốc và giải phóng audio', async () => {
    player.setEnabled(true);
    await run(500);
    player.reset();
    expect(v.volume).toBe(0.8);
    expect(audios.every((a) => a.released && a.paused)).toBe(true);
    await run(300);
    expect(v.volume).toBe(0.8);
  });
  it('bị chặn tự phát: báo người dùng, giữ tiếng gốc, bấm lại thì phát', async () => {
    FakeAudio.error = 'NotAllowedError';
    player.setEnabled(true);
    await run(500);
    expect(blocked).toHaveBeenLastCalledWith(true);
    expect(v.volume).toBe(0.8);
    FakeAudio.error = null;
    player.setEnabled(true);
    await run(300);
    expect(blocked).toHaveBeenLastCalledWith(false);
    expect(active()).toHaveLength(1);
  });
  it('AbortError không bị coi là chặn', async () => {
    FakeAudio.error = 'AbortError';
    player.setEnabled(true);
    await run(300);
    expect(player.blocked).toBe(false);
  });
  it('tải audio lỗi: giữ tiếng gốc và thử lại sau', async () => {
    fail = true;
    v.rate = 0.1;
    player.setEnabled(true);
    await run(500);
    expect(v.volume).toBe(0.8);
    const n = loads.length;
    await run(2000);
    expect(loads.length).toBe(n);
    fail = false;
    now += 10_000;
    await run(300);
    expect(loads.length).toBeGreaterThan(n);
    expect(active()).toHaveLength(1);
  });
  it('tạo lại giọng: bỏ audio cũ, tải phiên bản mới', async () => {
    player.setEnabled(true);
    await run(300);
    player.setParts([part(0, { script_rev: 'mới' })]);
    await run(300);
    expect(loads).toContain('mới');
    expect(active()).toHaveLength(1);
  });
});
