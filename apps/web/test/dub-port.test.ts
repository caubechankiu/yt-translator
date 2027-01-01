import { DubPlayer, type DubAudio, type DubPartInfo } from '@yt/shared';
import { describe, expect, it } from 'vitest';
import { VOLUME_TOLERANCE, iframePort } from '@/lib/client/dub-port';
import type { YTPlayer } from '@/lib/client/yt-iframe';

const part: DubPartInfo = {
  part_index: 0, word_from: 0, word_to: 1, start_ms: 0, end_ms: 60_000, has_script: true, has_audio: true,
  script_rev: 'r', cues: [{ start_ms: 0, end_ms: 20_000, text: 'câu' }],
};

/** IFrame Player giả; `fixedVolume` giả lập thiết bị bỏ qua `setVolume`; âm lượng báo về chậm một nhịp. */
function setup(fixedVolume = false) {
  const s = { t: 0, state: 1, rate: 1, volume: 80, reported: 80, muted: false, now: 0, blocked: false };
  const audio = { currentTime: 0, playbackRate: 1, preservesPitch: false, paused: true, pause() { this.paused = true; }, async play() {
    if (s.blocked) throw Object.assign(new Error(), { name: 'NotAllowedError' });
    this.paused = false;
  } };
  const player = {
    getCurrentTime: () => s.t, getPlayerState: () => s.state, getPlaybackRate: () => s.rate,
    getVolume: () => s.reported, setVolume: (v: number) => void (fixedVolume || (s.volume = v)),
    mute: () => void (s.muted = true), unMute: () => void (s.muted = false), isMuted: () => s.muted,
  } as unknown as YTPlayer;
  const dub = new DubPlayer({
    video: iframePort(() => player, () => s.now),
    loadAudio: async () => new Blob(), createAudio: () => audio as DubAudio, releaseAudio: () => {},
    now: () => s.now, volumeTolerance: VOLUME_TOLERANCE,
  });
  dub.setParts([part]);
  const run = async (ms: number) => {
    for (let i = 0; i < ms; i += 150) {
      s.now += 150;
      if (s.state === 1) s.t += 0.15 * s.rate;
      if (!audio.paused) audio.currentTime += 0.15 * audio.playbackRate;
      dub.tick();
      s.reported = s.volume;
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  return { s, audio, dub, run };
}

describe('iframePort + DubPlayer', () => {
  it('giảm tiếng gốc rồi khôi phục đúng mức', async () => {
    const { s, dub, run } = setup();
    dub.setEnabled(true);
    await run(3000);
    expect(s.volume).toBe(12);
    expect(s.muted).toBe(false);
    dub.setEnabled(false);
    expect(s.volume).toBe(80);
  });
  it('người dùng chỉnh âm lượng trên player', async () => {
    const { s, dub, run } = setup();
    dub.setEnabled(true);
    await run(3000);
    s.volume = s.reported = 50;
    await run(600);
    expect(s.volume).toBe(8);
    dub.setEnabled(false);
    expect(s.volume).toBe(50);
  });
  it('tua, chờ dữ liệu và đổi tốc độ', async () => {
    const { s, audio, dub, run } = setup();
    dub.setEnabled(true);
    await run(900);
    s.t = 15;
    s.state = 3;
    await run(300);
    expect(audio.paused).toBe(true);
    s.state = 1;
    s.rate = 1.5;
    await run(450);
    expect(audio.paused).toBe(false);
    expect(audio.playbackRate).toBe(1.5);
    expect(Math.abs(audio.currentTime - s.t)).toBeLessThan(0.3);
  });
  it('bị chặn tự phát: giữ tiếng gốc, bấm lại thì phát', async () => {
    const { s, audio, dub, run } = setup();
    s.blocked = true;
    dub.setEnabled(true);
    await run(900);
    expect(dub.blocked).toBe(true);
    expect(s.volume).toBe(80);
    s.blocked = false;
    dub.setEnabled(true);
    await run(450);
    expect(audio.paused).toBe(false);
  });
  it('thiết bị không cho chỉnh âm lượng: tắt tiếng khi đọc, mở lại khi hết câu và khi tắt', async () => {
    const { s, dub, run } = setup(true);
    dub.setEnabled(true);
    await run(3000);
    expect(s.muted).toBe(true);
    s.t = 25; // sau câu cuối: tiếng gốc trở lại
    await run(600);
    expect(s.muted).toBe(false);
    s.t = 5;
    await run(600);
    expect(s.muted).toBe(true);
    dub.setEnabled(false);
    expect(s.muted).toBe(false);
  });
});
