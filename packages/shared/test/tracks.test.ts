import { describe, expect, it } from 'vitest';
import { selectSourceTrack, type CaptionTrack } from '../src';

const t = (languageCode: string, kind?: string): CaptionTrack => ({
  languageCode,
  kind,
  baseUrl: `https://www.youtube.com/api/timedtext?lang=${languageCode}${kind ? `&kind=${kind}` : ''}`,
});

describe('selectSourceTrack', () => {
  it('bỏ qua khi có VI người làm', () => {
    expect(selectSourceTrack([t('en'), t('vi')])).toEqual({ ok: false, reason: 'has_vi_manual' });
    expect(selectSourceTrack([t('en', 'asr'), t('vi-VN')])).toEqual({ ok: false, reason: 'has_vi_manual' });
  });

  it('VI tự động không tính là VI người làm', () => {
    const r = selectSourceTrack([t('vi', 'asr'), t('en', 'asr')]);
    expect(r).toMatchObject({ ok: true, kind: 'asr', track: { languageCode: 'en' } });
  });

  it('bỏ qua khi không có EN', () => {
    expect(selectSourceTrack([t('fr'), t('de', 'asr')])).toEqual({ ok: false, reason: 'no_en' });
    expect(selectSourceTrack([])).toEqual({ ok: false, reason: 'no_en' });
  });

  it('ưu tiên EN người làm khi có cả hai', () => {
    const r = selectSourceTrack([t('en', 'asr'), t('fr'), t('en')]);
    expect(r).toMatchObject({ ok: true, kind: 'manual', track: { languageCode: 'en', kind: undefined } });
  });

  it('chỉ có EN tự động thì chọn asr', () => {
    expect(selectSourceTrack([t('en', 'asr')])).toMatchObject({ ok: true, kind: 'asr' });
  });

  it('EN theo vùng được coi là EN', () => {
    expect(selectSourceTrack([t('en-GB')])).toMatchObject({
      ok: true,
      kind: 'manual',
      track: { languageCode: 'en-GB' },
    });
  });

  it('không nhầm mã khác bắt đầu bằng "en"', () => {
    expect(selectSourceTrack([t('eng-x')])).toEqual({ ok: false, reason: 'no_en' });
  });
});
