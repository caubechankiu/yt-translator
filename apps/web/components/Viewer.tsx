'use client';

import { findCueIndex, type Cue } from '@yt/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadYouTubeApi, playerErrorMessage, type YTPlayer } from '@/lib/client/yt-iframe';

const POLL_MS = 150;

/** Trình phát IFrame + lớp phụ đề tiếng Việt + chế độ toàn màn hình của PWA. */
export function Viewer({ videoId, cues }: { videoId: string; cues: Cue[] }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const [idx, setIdx] = useState(-1);
  const [error, setError] = useState<string | null>(null);
  const [fs, setFs] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const mount = document.createElement('div');
    mountRef.current?.appendChild(mount);
    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;
        playerRef.current = new YT.Player(mount, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            playsinline: 1,
            cc_load_policy: 0,
            iv_load_policy: 3,
            rel: 0,
            fs: 0, // ẩn nút toàn màn hình gốc (trên iOS nó che mất lớp phụ đề)
            modestbranding: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (e) => e.target.unloadModule?.('captions'),
            onStateChange: (e) => {
              if (e.data === 1) e.target.unloadModule?.('captions');
            },
            onError: (e) => setError(playerErrorMessage(e.data)),
          },
        });
      })
      .catch((e: Error) => setError(e.message));
    return () => {
      cancelled = true;
      playerRef.current?.destroy();
      playerRef.current = null;
      mount.remove();
    };
  }, [videoId]);

  // Poll thời gian hiện tại; tìm dòng bằng binary search.
  useEffect(() => {
    const t = setInterval(() => {
      const p = playerRef.current;
      if (!p?.getCurrentTime) return;
      const i = findCueIndex(cues, p.getCurrentTime() * 1000);
      setIdx((old) => (old === i ? old : i));
    }, POLL_MS);
    return () => clearInterval(t);
  }, [cues]);

  const enterFs = useCallback(async () => {
    setFs(true);
    const el = boxRef.current;
    try {
      // Android hỗ trợ fullscreen trên phần tử; iOS (iPhone) không, khi đó container fixed đã gần như toàn màn hình.
      if (el?.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
      else (el as unknown as { webkitRequestFullscreen?: () => void })?.webkitRequestFullscreen?.();
    } catch {
      /* không hỗ trợ */
    }
    try {
      await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape');
    } catch {
      /* không được phép khóa hướng */
    }
  }, []);

  const exitFs = useCallback(async () => {
    setFs(false);
    try {
      screen.orientation?.unlock?.();
    } catch {
      /* bỏ qua */
    }
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
  }, []);

  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setFs(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const cue = idx >= 0 ? cues[idx] : null;

  return (
    <div ref={boxRef} className={fs ? 'viewer fs' : 'viewer'}>
      <div className="frame">
        <div ref={mountRef} className="player" />
        <div className="subtitle" aria-live="off">
          {cue && <span>{cue.text}</span>}
        </div>
      </div>
      {error && (
        <div className="player-error">
          <p>{error}</p>
          <a href={`https://www.youtube.com/watch?v=${videoId}`} target="_blank" rel="noreferrer">
            Mở trên YouTube
          </a>
        </div>
      )}
      <button className="fs-btn" onClick={fs ? exitFs : enterFs} aria-label={fs ? 'Thoát toàn màn hình' : 'Toàn màn hình'}>
        {fs ? '✕' : '⛶'}
      </button>
    </div>
  );
}
