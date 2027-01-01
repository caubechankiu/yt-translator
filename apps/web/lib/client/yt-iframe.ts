'use client';

/** Kiểu tối thiểu của YouTube IFrame Player API. */
export interface YTPlayer {
  getCurrentTime(): number;
  getPlayerState(): number;
  playVideo(): void;
  pauseVideo(): void;
  /** 0..100, không tính trạng thái tắt tiếng. */
  getVolume(): number;
  setVolume(v: number): void;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  getPlaybackRate(): number;
  destroy(): void;
  unloadModule?(name: string): void;
}

interface YTNamespace {
  Player: new (
    el: HTMLElement | string,
    opts: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?(e: { target: YTPlayer }): void;
        onError?(e: { data: number }): void;
        onStateChange?(e: { data: number; target: YTPlayer }): void;
      };
    },
  ) => YTPlayer;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let loading: Promise<YTNamespace> | null = null;

export function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  loading ??= new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(window.YT!);
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => {
      loading = null;
      reject(new Error('Không tải được YouTube IFrame API'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** Mã lỗi của IFrame Player -> thông báo. 101/150: chủ kênh tắt nhúng. */
export function playerErrorMessage(code: number): string {
  switch (code) {
    case 101:
    case 150:
    case 153:
      return 'Chủ kênh không cho phép phát video này bên ngoài YouTube.';
    case 100:
      return 'Video không tồn tại hoặc đã bị gỡ.';
    case 2:
      return 'Mã video không hợp lệ.';
    case 5:
      return 'Trình duyệt không phát được video này.';
    default:
      return `Lỗi trình phát (${code}).`;
  }
}
