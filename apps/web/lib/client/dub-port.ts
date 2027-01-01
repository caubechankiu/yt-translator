import type { DubVideoPort } from '@yt/shared';
import type { YTPlayer } from './yt-iframe';

/** Player vẫn báo âm lượng cũ sau khoảng này thì coi là thiết bị không cho chỉnh âm lượng. */
const VOLUME_TIMEOUT_MS = 1_000;
const PLAYING = 1;
/** IFrame Player dùng số nguyên 0..100. */
export const VOLUME_TOLERANCE = 0.011;

/**
 * Nối trình phát lồng tiếng với IFrame Player. Nếu `setVolume` không có tác dụng (ví dụ iOS)
 * thì chuyển sang tắt hẳn tiếng gốc khi cần nhỏ lại.
 */
export function iframePort(getPlayer: () => YTPlayer | null, now: () => number = Date.now): DubVideoPort {
  /** Player chưa sẵn sàng thì chưa có các hàm này. */
  const ready = () => {
    const p = getPlayer();
    return p?.getVolume ? p : null;
  };
  let pending: { from: number; want: number; since: number } | null = null;
  /** Khác `null` khi dùng cách tắt tiếng: mức giả lập và mức thật không đổi được. */
  let fixed: { level: number; real: number; muted: boolean } | null = null;

  const applyMute = (p: YTPlayer) => {
    const quiet = fixed!.level < fixed!.real * 0.9;
    if (quiet === fixed!.muted) return;
    // Người dùng đã tự tắt tiếng thì không đụng tới.
    if (quiet && p.isMuted()) return;
    fixed!.muted = quiet;
    if (quiet) p.mute();
    else p.unMute();
  };

  return {
    timeMs: () => (ready()?.getCurrentTime() ?? 0) * 1000,
    playing: () => ready()?.getPlayerState() === PLAYING,
    rate: () => ready()?.getPlaybackRate() ?? 1,
    suspended: () => !ready(),
    getVolume: () => {
      if (fixed) return fixed.level;
      const p = ready();
      const actual = (p?.getVolume() ?? 100) / 100;
      if (!p || !pending) return actual;
      if (Math.abs(actual - pending.from) > VOLUME_TOLERANCE) pending = null;
      else if (now() - pending.since > VOLUME_TIMEOUT_MS) {
        fixed = { level: pending.want, real: actual, muted: false };
        pending = null;
        applyMute(p);
        return fixed.level;
      }
      return actual;
    },
    setVolume: (v) => {
      const p = ready();
      if (!p) return;
      if (fixed) {
        fixed.level = v;
        applyMute(p);
        return;
      }
      const from = p.getVolume() / 100;
      p.setVolume(Math.round(v * 100));
      if (Math.abs(from - v) <= VOLUME_TOLERANCE) pending = null;
      else pending = { from, want: v, since: pending?.from === from ? pending.since : now() };
    },
  };
}
