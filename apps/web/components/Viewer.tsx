'use client';

import { DubPlayer, findCue, type Cue, type DubAudio, type DubbingDetail } from '@yt/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchDubAudio } from '@/lib/client/api';
import { VOLUME_TOLERANCE, iframePort } from '@/lib/client/dub-port';
import { loadYouTubeApi, playerErrorMessage, type YTPlayer } from '@/lib/client/yt-iframe';

const POLL_MS = 150;
/** Thời gian YouTube tự ẩn thanh điều khiển sau lần tương tác cuối khi đang phát (xấp xỉ). */
const CONTROLS_HIDE_MS = 3000;
const PLAYING = 1;
/** Lựa chọn bật lồng tiếng, nhớ trên thiết bị. */
const DUB_KEY = 'yt-vi-dubbing';

/** Trình phát IFrame + lớp phụ đề tiếng Việt + chế độ toàn màn hình của PWA. */
export function Viewer({ videoId, cues, dubbing = null }: { videoId: string; cues: Cue[]; dubbing?: DubbingDetail | null }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const dubRef = useRef<DubPlayer | null>(null);
  const [text, setText] = useState('');
  const [dubOn, setDubOn] = useState(false);
  const [dubBlocked, setDubBlocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fs, setFs] = useState(false);
  // Không đọc được trạng thái thanh điều khiển trong iframe nên ước lượng: hạ phụ đề khi đoán là đã ẩn.
  const [low, setLow] = useState(false);
  const playingRef = useRef(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  /** Có tương tác với player -> thanh điều khiển hiện; đang phát thì sau CONTROLS_HIDE_MS sẽ ẩn lại. */
  const wake = useCallback(() => {
    setLow(false);
    clearTimeout(hideTimer.current);
    if (playingRef.current) hideTimer.current = setTimeout(() => setLow(true), CONTROLS_HIDE_MS);
  }, []);

  const hideNow = useCallback(() => {
    clearTimeout(hideTimer.current);
    if (playingRef.current) setLow(true);
  }, []);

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
              if (e.data === PLAYING) e.target.unloadModule?.('captions');
              playingRef.current = e.data === PLAYING;
              wake();
            },
            onError: (e) => setError(playerErrorMessage(e.data)),
          },
        });
      })
      .catch((e: Error) => setError(e.message));
    return () => {
      cancelled = true;
      clearTimeout(hideTimer.current);
      playerRef.current?.destroy();
      playerRef.current = null;
      mount.remove();
    };
  }, [videoId, wake]);

  // Chạm/click vào iframe làm trang mất focus: coi là tương tác, rồi lấy lại focus để lần chạm sau vẫn bắt được.
  useEffect(() => {
    const onBlur = () => {
      const active = document.activeElement;
      if (!(active instanceof HTMLIFrameElement) || !mountRef.current?.contains(active)) return;
      wake();
      setTimeout(() => window.focus(), 0);
    };
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, [wake]);

  useEffect(() => {
    const dub = new DubPlayer({
      video: iframePort(() => playerRef.current),
      loadAudio: (p) => fetchDubAudio(videoId, p.part_index),
      createAudio: (blob) => new Audio(URL.createObjectURL(blob)),
      releaseAudio: (a: DubAudio) => URL.revokeObjectURL((a as HTMLAudioElement).src),
      onBlockedChange: setDubBlocked,
      volumeTolerance: VOLUME_TOLERANCE,
    });
    dubRef.current = dub;
    const on = localStorage.getItem(DUB_KEY) === '1';
    dub.setEnabled(on);
    setDubOn(on);
    return () => {
      dub.reset();
      dubRef.current = null;
    };
  }, [videoId]);

  useEffect(() => dubRef.current?.setParts(dubbing?.parts ?? []), [videoId, dubbing]);

  const toggleDub = () => {
    const dub = dubRef.current;
    if (!dub) return;
    // Đang bị chặn: lần bấm này là thao tác trình duyệt cần để cho phát.
    const on = dub.blocked || !dub.enabled;
    dub.setEnabled(on);
    setDubOn(on);
    localStorage.setItem(DUB_KEY, on ? '1' : '0');
  };

  // Poll thời gian hiện tại: đồng bộ lồng tiếng rồi chọn câu cần hiện.
  useEffect(() => {
    const t = setInterval(() => {
      const p = playerRef.current;
      if (!p?.getCurrentTime) return;
      const dub = dubRef.current;
      dub?.tick();
      const cue = dub?.display ? dub.display.cue : findCue(cues, p.getCurrentTime() * 1000);
      setText(cue?.text ?? '');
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

  const audioCount = dubbing?.parts.filter((p) => p.has_audio).length ?? 0;

  return (
    <div ref={boxRef} className={fs ? 'viewer fs' : 'viewer'}>
      <div
        className="frame"
        onPointerEnter={(e) => e.pointerType === 'mouse' && wake()}
        onPointerLeave={(e) => e.pointerType === 'mouse' && hideNow()}
      >
        <div ref={mountRef} className="player" />
        <div className={low ? 'subtitle low' : 'subtitle'} aria-live="off">
          {text && <span>{text}</span>}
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
      {dubbing && audioCount > 0 && (
        <div className="dub-bar">
          <button onClick={toggleDub} aria-pressed={dubOn && !dubBlocked}>
            {dubBlocked ? 'Bấm để bật lồng tiếng' : dubOn ? 'Tắt lồng tiếng' : 'Bật lồng tiếng'}
          </button>
          {audioCount < dubbing.total_parts && (
            <span>
              Lồng tiếng chưa đủ ({audioCount}/{dubbing.total_parts} phần)
            </span>
          )}
        </div>
      )}
      <button className="fs-btn" onClick={fs ? exitFs : enterFs} aria-label={fs ? 'Thoát toàn màn hình' : 'Toàn màn hình'}>
        {fs ? '✕' : '⛶'}
      </button>
    </div>
  );
}
