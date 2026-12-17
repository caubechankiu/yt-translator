/**
 * Chạy ở MAIN world của youtube.com, inject sớm (document_start):
 * - Hook fetch/XHR để ghi lại URL /api/timedtext mà player gửi (có token `pot`).
 * - Đọc captionTracks từ player response (cả khi điều hướng kiểu SPA).
 * - Tải phụ đề json3 của track nguồn theo yêu cầu từ ISOLATED world.
 */
import type { CaptionTrack } from '@yt/shared';
import { defineContentScript } from 'wxt/utils/define-content-script';
import {
  BRIDGE_TAG,
  buildTimedtextUrl,
  type BridgeEnvelope,
  type MainRequest,
  type MainResponse,
  type VideoInfo,
} from '../src/lib/yt-bridge';

interface PlayerResponse {
  videoDetails?: { videoId?: string; title?: string; author?: string };
  captions?: {
    playerCaptionsTracklistRenderer?: {
      captionTracks?: {
        baseUrl: string;
        languageCode: string;
        kind?: string;
        vssId?: string;
        name?: { simpleText?: string; runs?: { text: string }[] };
      }[];
    };
  };
}

interface Player extends HTMLElement {
  getPlayerResponse?(): PlayerResponse | undefined;
  isSubtitlesOn?(): boolean;
  toggleSubtitlesOn?(): void;
  toggleSubtitles?(): void;
  loadModule?(name: string): void;
  setOption?(module: string, option: string, value: unknown): void;
}

export default defineContentScript({
  matches: ['https://www.youtube.com/*'],
  runAt: 'document_start',
  world: 'MAIN',
  main() {
    const captured = new Map<string, string>();
    /** Nội dung json3 mà chính player đã tải, theo khóa `videoId|lang|kind`. */
    const bodies = new Map<string, unknown>();
    const bodyKey = (v: string, lang: string, kind?: string | null) => `${v}|${lang}|${kind ?? ''}`;
    const origFetch = window.fetch.bind(window);

    const timedtextUrl = (raw: unknown): URL | null => {
      try {
        const s = typeof raw === 'string' ? raw : raw instanceof Request ? raw.url : raw instanceof URL ? raw.href : '';
        if (!s.includes('/api/timedtext')) return null;
        return new URL(s, location.href);
      } catch {
        return null;
      }
    };

    const record = (u: URL) => {
      const v = u.searchParams.get('v');
      if (v) {
        captured.set(v, u.toString());
        console.debug('[yt-vi] bắt được URL timedtext', v, u.toString());
      }
    };

    /** Lưu nội dung response timedtext của player (bỏ qua bản dịch tự động `tlang`). */
    const recordBody = (u: URL, status: number, text: string) => {
      const v = u.searchParams.get('v');
      const lang = u.searchParams.get('lang');
      console.debug('[yt-vi] response timedtext', v, lang, u.searchParams.get('kind'), 'status', status, 'độ dài', text.length);
      if (!v || !lang || u.searchParams.has('tlang') || !text.trim()) return;
      try {
        const json = JSON.parse(text) as { events?: unknown[] };
        if (Array.isArray(json.events) && json.events.length > 0) {
          bodies.set(bodyKey(v, lang, u.searchParams.get('kind')), json);
        }
      } catch {
        /* không phải json3 */
      }
    };

    window.fetch = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
      const u = timedtextUrl(input);
      if (u) record(u);
      const p = origFetch(input, init);
      if (u) {
        void p.then((res) => res.clone().text().then((t) => recordBody(u, res.status, t))).catch(() => {});
      }
      return p;
    } as typeof fetch;
    const origOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: unknown[]) {
      const u = timedtextUrl(args[1]);
      if (u) {
        record(u);
        this.addEventListener('load', () => {
          try {
            const t =
              this.responseType === '' || this.responseType === 'text'
                ? this.responseText
                : this.responseType === 'json'
                  ? JSON.stringify(this.response)
                  : '';
            recordBody(u, this.status, t ?? '');
          } catch {
            /* bỏ qua */
          }
        });
      }
      return (origOpen as (...a: unknown[]) => void).apply(this, args);
    } as typeof XMLHttpRequest.prototype.open;

    const player = () => document.getElementById('movie_player') as Player | null;

    function playerResponse(videoId: string): PlayerResponse | null {
      const fromPlayer = player()?.getPlayerResponse?.();
      if (fromPlayer?.videoDetails?.videoId === videoId) return fromPlayer;
      const initial = (window as unknown as { ytInitialPlayerResponse?: PlayerResponse }).ytInitialPlayerResponse;
      if (initial?.videoDetails?.videoId === videoId) return initial;
      return null;
    }

    function info(videoId: string): VideoInfo | null {
      const pr = playerResponse(videoId);
      if (!pr) return null;
      const raw = pr.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
      const tracks: CaptionTrack[] = raw.map((t) => ({
        languageCode: t.languageCode,
        kind: t.kind,
        baseUrl: t.baseUrl,
        vssId: t.vssId,
        name: t.name?.simpleText ?? t.name?.runs?.map((r) => r.text).join(''),
      }));
      console.debug('[yt-vi] captionTracks', videoId, tracks);
      return {
        videoId,
        title: pr.videoDetails?.title ?? document.title.replace(/ - YouTube$/, ''),
        channel: pr.videoDetails?.author ?? null,
        tracks,
      };
    }

    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

    /**
     * Tạm bật CC với đúng track nguồn để player tự tải phụ đề (request hợp lệ, có token `pot`),
     * chờ bắt được nội dung rồi trả CC về trạng thái cũ.
     */
    async function triggerCaptions(videoId: string, track: CaptionTrack): Promise<void> {
      const p = player();
      if (!p) return;
      const key = bodyKey(videoId, track.languageCode, track.kind);
      const wasOn = p.isSubtitlesOn?.() ?? false;
      try {
        p.loadModule?.('captions');
        if (wasOn) {
          // Đang bật: tắt rồi bật lại để player tải lại.
          p.toggleSubtitles?.();
          await sleep(200);
          p.toggleSubtitles?.();
        } else if (p.toggleSubtitlesOn) p.toggleSubtitlesOn();
        else p.toggleSubtitles?.();
        await sleep(300);
        try {
          p.setOption?.('captions', 'track', { languageCode: track.languageCode, kind: track.kind ?? '' });
        } catch (e) {
          console.debug('[yt-vi] setOption captions.track lỗi', e);
        }
        for (let i = 0; i < 40 && !bodies.has(key); i++) await sleep(200);
        console.debug('[yt-vi] sau khi bật CC: có nội dung track nguồn =', bodies.has(key), 'có URL =', captured.has(videoId));
      } finally {
        if (!wasOn && (p.isSubtitlesOn?.() ?? true)) p.toggleSubtitles?.();
      }
    }

    async function tryFetch(url: string): Promise<unknown | null> {
      try {
        const res = await origFetch(url, { credentials: 'include' });
        const text = await res.text();
        console.debug('[yt-vi] tải lại timedtext: status', res.status, 'độ dài', text.length, url);
        if (!res.ok || !text.trim()) return null;
        const json = JSON.parse(text) as { events?: unknown[] };
        return Array.isArray(json.events) && json.events.length > 0 ? json : null;
      } catch (e) {
        console.debug('[yt-vi] tải lại timedtext lỗi', e, url);
        return null;
      }
    }

    /** Khi đang chiếu quảng cáo, request timedtext thuộc về video quảng cáo: chờ hết quảng cáo (tối đa 90 giây). */
    async function waitForAdEnd(): Promise<void> {
      for (let i = 0; i < 180 && player()?.classList.contains('ad-showing'); i++) await sleep(500);
    }

    async function fetchTrack(videoId: string, track: CaptionTrack): Promise<MainResponse> {
      const key = bodyKey(videoId, track.languageCode, track.kind);
      console.debug('[yt-vi] fetchTrack', key);
      if (!bodies.has(key)) {
        await waitForAdEnd();
        await triggerCaptions(videoId, track);
      }
      const body = bodies.get(key);
      if (body) return { type: 'fetchTrack', ok: true, json: body, via: 'player' };
      const cap = captured.get(videoId) ?? null;
      if (cap) {
        const json = await tryFetch(buildTimedtextUrl(cap, track, location.origin));
        if (json) return { type: 'fetchTrack', ok: true, json, via: 'captured' };
      }
      const json = await tryFetch(buildTimedtextUrl(null, track, location.origin));
      if (json) return { type: 'fetchTrack', ok: true, json, via: 'baseUrl' };
      return { type: 'fetchTrack', ok: false, error: 'Không lấy được phụ đề (YouTube trả về rỗng hoặc lỗi)' };
    }

    window.addEventListener('message', (ev: MessageEvent<BridgeEnvelope<MainRequest>>) => {
      const d = ev.data;
      if (ev.source !== window || d?.tag !== BRIDGE_TAG || d.dir !== 'req') return;
      const reply = (body: MainResponse) =>
        window.postMessage({ tag: BRIDGE_TAG, dir: 'res', id: d.id, body } satisfies BridgeEnvelope<MainResponse>, '*');
      if (d.body.type === 'info') reply({ type: 'info', info: info(d.body.videoId) });
      else if (d.body.type === 'fetchTrack') void fetchTrack(d.body.videoId, d.body.track).then(reply);
    });

    if (import.meta.env.DEV) {
      Object.assign(window, { __ytViDebug: { captured, bodies, info } });
    }
  },
});
