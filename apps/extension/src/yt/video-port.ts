import type { DubVideoPort } from '@yt/shared';

/** Nối trình phát lồng tiếng với thẻ `<video>` của YouTube. */
export function youtubePort(getPlayer: () => HTMLElement | null): DubVideoPort {
  const video = () => getPlayer()?.querySelector<HTMLVideoElement>('video') ?? null;
  return {
    timeMs: () => (video()?.currentTime ?? 0) * 1000,
    playing: () => {
      const v = video();
      return !!v && !v.paused && !v.ended && !v.seeking && v.readyState >= 3;
    },
    rate: () => video()?.playbackRate ?? 1,
    getVolume: () => video()?.volume ?? 1,
    setVolume: (x) => {
      const v = video();
      if (v) v.volume = Math.min(1, Math.max(0, x));
    },
    suspended: () => !video() || !!getPlayer()?.classList.contains('ad-showing'),
  };
}
