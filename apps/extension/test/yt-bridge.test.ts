import { describe, expect, it } from 'vitest';
import { buildTimedtextUrl } from '../src/lib/yt-bridge';

const captured =
  'https://www.youtube.com/api/timedtext?v=abcdefghijk&ei=E&caps=asr&opi=1&xoaf=5&hl=en&ip=0.0.0.0&ipbits=0&expire=9&sparams=ip,ipbits,expire,v,ei,caps,opi,xoaf&signature=SIG&key=yt8&kind=asr&lang=en&tlang=vi&fmt=srv3&xorb=2&xobt=3&xovt=3&cbr=Chrome&c=WEB&cver=2.2&pot=POTOKEN';

describe('buildTimedtextUrl', () => {
  it('giữ pot/c/cver từ URL đã bắt, thay lang/kind theo track nguồn, đặt fmt=json3, bỏ tlang', () => {
    const u = new URL(
      buildTimedtextUrl(captured, {
        languageCode: 'en-GB',
        baseUrl: 'https://www.youtube.com/api/timedtext?v=abcdefghijk&lang=en-GB&name=CC&caps=asr',
      }),
    );
    expect(u.searchParams.get('pot')).toBe('POTOKEN');
    expect(u.searchParams.get('c')).toBe('WEB');
    expect(u.searchParams.get('signature')).toBe('SIG');
    expect(u.searchParams.get('lang')).toBe('en-GB');
    expect(u.searchParams.get('name')).toBe('CC');
    expect(u.searchParams.has('kind')).toBe(false);
    expect(u.searchParams.has('tlang')).toBe(false);
    expect(u.searchParams.get('fmt')).toBe('json3');
  });

  it('track ASR giữ kind=asr', () => {
    const u = new URL(buildTimedtextUrl(captured, { languageCode: 'en', kind: 'asr', baseUrl: '/api/timedtext?v=abcdefghijk&lang=en&kind=asr' }));
    expect(u.searchParams.get('kind')).toBe('asr');
    expect(u.searchParams.get('pot')).toBe('POTOKEN');
  });

  it('dự phòng: không có URL đã bắt thì dùng baseUrl + fmt=json3', () => {
    const u = new URL(buildTimedtextUrl(null, { languageCode: 'en', baseUrl: '/api/timedtext?v=abcdefghijk&lang=en' }));
    expect(u.origin + u.pathname).toBe('https://www.youtube.com/api/timedtext');
    expect(u.searchParams.get('fmt')).toBe('json3');
    expect(u.searchParams.has('pot')).toBe(false);
  });
});
