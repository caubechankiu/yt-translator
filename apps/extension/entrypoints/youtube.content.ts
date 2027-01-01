import {
  DubPlayer,
  computeSourceHash,
  parseJson3,
  selectSourceTrack,
  type Json3,
  type DubAudio,
  type DubbingDetail,
  type TrackSelection,
  type VideoDetail,
} from '@yt/shared';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { fromBase64 } from '../src/lib/base64';
import type { RunningState } from '../src/lib/manager';
import { sendBg, type BgEvent } from '../src/lib/messages';
import type { TranslateMode } from '../src/lib/translator';
import { BRIDGE_TAG, type BridgeEnvelope, type MainRequest, type MainResponse, type VideoInfo } from '../src/lib/yt-bridge';
import { Controls } from '../src/yt/controls';
import { deriveDubUi, retranslateConfirm, shouldPoll } from '../src/yt/dub-ui';
import { Overlay } from '../src/yt/overlay';
import { deriveUi } from '../src/yt/ui-state';
import { youtubePort } from '../src/yt/video-port';

const DUB_TICK_MS = 50;
const DUB_POLL_MS = 5_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Gọi script MAIN world qua window.postMessage. */
function callMain(body: MainRequest, timeoutMs = 30_000): Promise<MainResponse | null> {
  const id = Math.random().toString(36).slice(2);
  return new Promise((resolve) => {
    const timer = setTimeout(() => done(null), timeoutMs);
    function onMsg(ev: MessageEvent<BridgeEnvelope<MainResponse>>) {
      const d = ev.data;
      if (ev.source === window && d?.tag === BRIDGE_TAG && d.dir === 'res' && d.id === id) done(d.body);
    }
    function done(r: MainResponse | null) {
      clearTimeout(timer);
      window.removeEventListener('message', onMsg);
      resolve(r);
    }
    window.addEventListener('message', onMsg);
    window.postMessage({ tag: BRIDGE_TAG, dir: 'req', id, body } satisfies BridgeEnvelope<MainRequest>, '*');
  });
}

const currentVideoId = () =>
  location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null;

export default defineContentScript({
  matches: ['https://www.youtube.com/*'],
  runAt: 'document_idle',
  main() {
    const overlay = new Overlay();
    let overlayEnabled = true;

    // Trạng thái của video đang xem.
    let gen = 0;
    let videoId: string | null = null;
    let info: VideoInfo | null = null;
    let selection: TrackSelection | null = null;
    let video: VideoDetail | null | undefined;
    let running: RunningState | null = null;
    let localError: string | undefined;
    let preparing = false;

    // Lồng tiếng của video đang xem.
    let dubbing: DubbingDetail | null | undefined;
    let synthesizing = false;
    let voice = '';
    let dubError: string | undefined;
    let dubBusy = false;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;

    const dubPlayer = new DubPlayer({
      video: youtubePort(() => document.getElementById('movie_player')),
      loadAudio: async (p) => {
        const r = await sendBg({ type: 'dubbing:audio', videoId: videoId!, part: p.part_index });
        if (!r.ok) throw new Error(r.error);
        return new Blob([fromBase64(r.base64)], { type: 'audio/webm' });
      },
      createAudio: (blob) => new Audio(URL.createObjectURL(blob)),
      releaseAudio: (a: DubAudio) => URL.revokeObjectURL((a as HTMLAudioElement).src),
      onBlockedChange: () => render(),
      log: (...a) => console.debug('[yt-vi]', ...a),
    });
    overlay.dubDisplay = () => dubPlayer.display;
    setInterval(() => dubPlayer.tick(), DUB_TICK_MS);

    const controls = new Controls({
      onAction: (a) => void start(a),
      onToggleOverlay: () => {
        overlayEnabled = !overlayEnabled;
        overlay.setEnabled(overlayEnabled);
        void chrome.storage.local.set({ overlayEnabled });
        render();
      },
      onOpenOptions: () => void sendBg({ type: 'options:open' }),
      onDubStart: (mode) => void dubAction({ type: 'dubbing:start', mode }),
      onDubToggle: () => {
        // Đang bị trình duyệt chặn: lần bấm này là thao tác cần có để phát được.
        const on = dubPlayer.blocked || !dubPlayer.enabled;
        dubPlayer.setEnabled(on);
        void chrome.storage.local.set({ dubbingEnabled: on });
        render();
      },
      onDubDelete: () => {
        if (window.confirm('Xóa lồng tiếng của video này? Phụ đề được giữ nguyên.')) void dubAction({ type: 'dubbing:delete' });
      },
    });

    function render() {
      if (!videoId) return;
      const s = preparing
        ? ({ kind: 'running', done: 0, total: 0 } as const)
        : deriveUi({ videoId, selection, video, running, localError });
      controls.render(s, { hasCues: overlay.cueCount > 0, enabled: overlayEnabled });
      controls.renderDub(
        preparing ? null : deriveDubUi({ videoId, video, dubbing, running, synthesizing, voice, localError: dubError }),
        { enabled: dubPlayer.enabled, blocked: dubPlayer.blocked },
        dubBusy,
      );
    }

    /** Đọc trạng thái lồng tiếng; còn đang tạo thì tự hỏi lại định kỳ. */
    async function loadDubbing(g: number) {
      clearTimeout(pollTimer);
      if (!videoId || g !== gen) return;
      const id = videoId;
      const r = await sendBg({ type: 'dubbing:get', videoId: id });
      if (g !== gen) return;
      if (r.ok) {
        ({ dubbing, synthesizing, voice } = r);
        dubPlayer.setParts(dubbing?.parts ?? []);
      }
      render();
      clearTimeout(pollTimer);
      if (shouldPoll({ videoId: id, running, synthesizing })) pollTimer = setTimeout(() => void loadDubbing(g), DUB_POLL_MS);
    }

    async function dubAction(a: { type: 'dubbing:start'; mode: 'continue' | 'revoice' } | { type: 'dubbing:delete' }) {
      if (!videoId || dubBusy) return;
      const g = gen;
      const id = videoId;
      const title = video?.title ?? info?.title ?? '';
      dubBusy = true;
      dubError = undefined;
      render();
      const r = await sendBg(a.type === 'dubbing:start' ? { ...a, videoId: id, title } : { ...a, videoId: id });
      if (g !== gen) return;
      dubBusy = false;
      if (!r.ok) dubError = r.error;
      else if (a.type === 'dubbing:start' && a.mode === 'continue') {
        running = { kind: 'dubbing', videoId: id, title, done: 0, total: 0, startedAt: Date.now() };
      }
      await loadDubbing(g);
    }

    async function ensureMounted(g: number) {
      for (let i = 0; i < 40 && g === gen; i++) {
        const player = document.getElementById('movie_player');
        if (player) overlay.attach(player);
        if (controls.mount() && player) return;
        await sleep(250);
      }
    }

    async function loadVideo(g: number) {
      if (!videoId) return;
      const res = await sendBg({ type: 'video:get', videoId });
      if (g !== gen) return;
      if (res.ok) {
        video = res.video;
        overlay.setCues(video?.cues ?? []);
        if (localError && !/phụ đề|lượt dịch/i.test(localError)) localError = undefined;
      } else {
        localError = res.error;
      }
      render();
    }

    async function onNavigate() {
      const id = currentVideoId();
      if (id === videoId) return;
      const g = ++gen;
      videoId = id;
      info = null;
      selection = null;
      video = undefined;
      localError = undefined;
      preparing = false;
      clearTimeout(pollTimer);
      dubPlayer.reset();
      dubbing = undefined;
      synthesizing = false;
      dubError = undefined;
      dubBusy = false;
      overlay.setCues([]);
      if (!id) {
        overlay.detach();
        controls.unmount();
        return;
      }
      await ensureMounted(g);
      render();
      const state = await sendBg({ type: 'translate:state' });
      running = state.running;
      // Chờ player response của video mới (điều hướng SPA cần thêm chút thời gian).
      for (let i = 0; i < 30 && g === gen && !info; i++) {
        const r = await callMain({ type: 'info', videoId: id }, 3000);
        if (r?.type === 'info' && r.info) info = r.info;
        else await sleep(500);
      }
      if (g !== gen) return;
      if (info) selection = selectSourceTrack(info.tracks);
      else localError = 'Không đọc được thông tin phụ đề của video';
      await Promise.all([loadVideo(g), loadDubbing(g)]);
    }

    async function start(mode: TranslateMode) {
      if (!videoId || !info || !selection?.ok) return;
      if (
        mode === 'retranslate' &&
        !window.confirm(retranslateConfirm(!!dubbing))
      ) {
        return;
      }
      const g = gen;
      const id = videoId;
      const { track, kind } = selection;
      preparing = true;
      localError = undefined;
      render();
      try {
        console.debug('[yt-vi] bắt đầu', mode, id, 'track nguồn', track.languageCode, kind);
        const r = await callMain({ type: 'fetchTrack', videoId: id, track }, 120_000);
        console.debug('[yt-vi] kết quả fetchTrack', r && r.type === 'fetchTrack' ? (r.ok ? `ok (${r.via})` : r.error) : r);
        if (g !== gen) return;
        if (!r || r.type !== 'fetchTrack' || !r.ok) {
          localError = r && r.type === 'fetchTrack' && !r.ok ? r.error : 'Không lấy được phụ đề';
          return;
        }
        const lines = parseJson3(r.json as Json3, kind);
        console.debug('[yt-vi] số dòng nguồn', lines.length);
        if (lines.length === 0) {
          localError = 'Không lấy được phụ đề (nội dung rỗng)';
          return;
        }
        const sourceHash = await computeSourceHash(track.languageCode, kind, lines);
        const res = await sendBg({
          type: 'translate:start',
          mode,
          job: { videoId: id, title: info.title, channel: info.channel, kind, lang: track.languageCode, sourceHash, lines },
        });
        console.debug('[yt-vi] translate:start', res);
        if (!res.ok) {
          localError = res.error;
          return;
        }
        running = { videoId: id, title: info.title, done: 0, total: 0, startedAt: Date.now() };
      } finally {
        preparing = false;
        if (g === gen) render();
      }
    }

    chrome.runtime.onMessage.addListener((ev: BgEvent) => {
      if (ev?.type === 'translate:progress') {
        running = { videoId: ev.videoId, title: running?.title ?? '', done: ev.done, total: ev.total, startedAt: 0 };
        if (ev.videoId === videoId) {
          if (ev.cues) overlay.addCues(ev.cues);
          // Sự kiện đầu tiên của lượt dịch: đồng bộ lại (dịch lại/nguồn đổi đã xóa bản cũ).
          else {
            void loadVideo(gen);
            void loadDubbing(gen);
          }
        }
        render();
      } else if (ev?.type === 'translate:finished') {
        running = null;
        if (ev.videoId === videoId) void loadVideo(gen);
        else render();
      } else if (ev?.type === 'dubbing:progress') {
        running = { kind: 'dubbing', videoId: ev.videoId, title: running?.title ?? '', done: ev.done, total: ev.total, startedAt: 0 };
        if (ev.videoId === videoId) void loadDubbing(gen);
        else render();
      } else if (ev?.type === 'dubbing:finished') {
        running = null;
        if (ev.videoId === videoId) {
          dubError = ev.error;
          void loadDubbing(gen);
        } else render();
      }
      return false;
    });

    void chrome.storage.local.get(['overlayEnabled', 'dubbingEnabled']).then((v) => {
      if (v.dubbingEnabled === true) dubPlayer.setEnabled(true);
      overlayEnabled = v.overlayEnabled !== false;
      overlay.setEnabled(overlayEnabled);
      render();
    });

    document.addEventListener('yt-navigate-finish', () => void onNavigate());
    void onNavigate();
  },
});
