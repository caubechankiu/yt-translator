import { describe, expect, it } from 'vitest';
import { parseJson3 } from '../src';
import manual from './fixtures/manual.json3.json';
import asr from './fixtures/asr.json3.json';

describe('parseJson3', () => {
  it('phụ đề người làm: bỏ dòng rỗng, chuẩn hóa khoảng trắng, đánh số 1..N', () => {
    expect(parseJson3(manual, 'manual')).toEqual([
      { n: 1, start_ms: 1500, end_ms: 3500, text: 'Hello everyone,' },
      { n: 2, start_ms: 3600, end_ms: 6000, text: 'welcome back to the channel.' },
      { n: 3, start_ms: 7000, end_ms: 10000, text: 'Today we talk about React.' },
    ]);
  });

  it('ASR: bỏ event cửa sổ, gộp aAppend vào dòng trước, cắt end tại start dòng sau', () => {
    expect(parseJson3(asr, 'asr')).toEqual([
      { n: 1, start_ms: 160, end_ms: 2480, text: "so what we're gonna" },
      { n: 2, start_ms: 2480, end_ms: 4960, text: 'do today is basically' },
      { n: 3, start_ms: 4960, end_ms: 8400, text: 'build an app [Music]' },
    ]);
  });

  it('dữ liệu rỗng cho danh sách rỗng', () => {
    expect(parseJson3({}, 'manual')).toEqual([]);
    expect(parseJson3({ events: [] }, 'asr')).toEqual([]);
  });
});
