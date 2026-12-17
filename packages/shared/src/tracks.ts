import type { CaptionTrack, SourceKind } from './types';

export type SkipReason = 'has_vi_manual' | 'no_en';

export type TrackSelection =
  | { ok: true; track: CaptionTrack; kind: SourceKind }
  | { ok: false; reason: SkipReason };

const isLang = (code: string, lang: string) => {
  const c = code.toLowerCase();
  return c === lang || c.startsWith(`${lang}-`);
};
const isAsr = (t: CaptionTrack) => t.kind === 'asr';

export const SKIP_REASON_TEXT: Record<SkipReason, string> = {
  has_vi_manual: 'Video đã có phụ đề tiếng Việt',
  no_en: 'Video không có phụ đề tiếng Anh',
};

/** Chọn track nguồn theo luật trong spec `caption-extraction`. */
export function selectSourceTrack(tracks: CaptionTrack[]): TrackSelection {
  if (tracks.some((t) => isLang(t.languageCode, 'vi') && !isAsr(t))) {
    return { ok: false, reason: 'has_vi_manual' };
  }
  const en = tracks.filter((t) => isLang(t.languageCode, 'en'));
  const manual = en.find((t) => !isAsr(t));
  if (manual) return { ok: true, track: manual, kind: 'manual' };
  const asr = en.find(isAsr);
  if (asr) return { ok: true, track: asr, kind: 'asr' };
  return { ok: false, reason: 'no_en' };
}
