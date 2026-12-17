import type { CaptionTrack } from '@yt/shared';

/** Giao tiếp giữa MAIN world và ISOLATED world trên youtube.com qua window.postMessage. */
export const BRIDGE_TAG = 'yt-vi-bridge';

export interface VideoInfo {
  videoId: string;
  title: string;
  channel: string | null;
  tracks: CaptionTrack[];
}

export type MainRequest =
  | { type: 'info'; videoId: string }
  | { type: 'fetchTrack'; videoId: string; track: CaptionTrack };

export type MainResponse =
  | { type: 'info'; info: VideoInfo | null }
  | { type: 'fetchTrack'; ok: true; json: unknown; via: 'player' | 'captured' | 'baseUrl' }
  | { type: 'fetchTrack'; ok: false; error: string };

export interface BridgeEnvelope<T> {
  tag: typeof BRIDGE_TAG;
  dir: 'req' | 'res';
  id: string;
  body: T;
}

/** Thay các tham số nhận diện track trong URL timedtext đã bắt bằng tham số của track nguồn. */
export function buildTimedtextUrl(captured: string | null, track: CaptionTrack, base = 'https://www.youtube.com'): string {
  const target = new URL(track.baseUrl, base);
  const u = captured ? new URL(captured, base) : target;
  if (captured) {
    for (const k of ['lang', 'kind', 'name', 'tlang']) u.searchParams.delete(k);
    for (const k of ['lang', 'kind', 'name']) {
      const v = target.searchParams.get(k);
      if (v !== null) u.searchParams.set(k, v);
    }
    if (!u.searchParams.has('lang')) u.searchParams.set('lang', track.languageCode);
    if (track.kind && !u.searchParams.has('kind')) u.searchParams.set('kind', track.kind);
  }
  u.searchParams.set('fmt', 'json3');
  return u.toString();
}
