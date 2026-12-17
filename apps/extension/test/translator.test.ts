import { splitChunks, type SourceLine } from '@yt/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatResult } from '../src/lib/chat-types';
import { MAX_ATTEMPTS, runTranslation, type Progress, type TranslateJob } from '../src/lib/translator';
import { FakeApi } from './fake-api';

const VID = 'abcdefghijk';

/** 200 dòng -> 3 chunk (khoảng lặng lớn sau dòng 70 và 140). */
function makeLines(n = 200): SourceLine[] {
  const out: SourceLine[] = [];
  let t = 0;
  for (let i = 1; i <= n; i++) {
    out.push({ n: i, start_ms: t, end_ms: t + 1500, text: `line ${i}` });
    t += 1500 + (i % 70 === 0 ? 3000 : 100);
  }
  return out;
}

const job = (over: Partial<TranslateJob> = {}): TranslateJob => ({
  videoId: VID,
  title: 'Video thử',
  channel: 'Kênh',
  kind: 'manual',
  lang: 'en',
  sourceHash: 'hash-1',
  lines: makeLines(),
  ...over,
});

/** ChatGPT giả: trả về bản dịch hợp lệ 1:1 cho mọi dòng trong phần "CẦN DỊCH". */
function answer(prompt: string): string {
  const part = prompt.split('CẦN DỊCH:')[1]!;
  const ns = [...part.matchAll(/^\[(\d+)\]/gm)].map((m) => m[1]);
  return '```\n' + ns.map((n) => `[${n}] dòng ${n}`).join('\n') + '\n```';
}
const firstLine = (prompt: string) => Number(/CẦN DỊCH:\n\[(\d+)\]/.exec(prompt)![1]);

let api: FakeApi;
let prompts: string[];
let progress: Progress[];
const deps = (chat: (p: string) => Promise<ChatResult>) => ({
  api,
  chat: async (p: string) => {
    prompts.push(p);
    return chat(p);
  },
  sleep: vi.fn(async () => {}),
  random: () => 0.5,
  onProgress: (p: Progress) => progress.push(p),
});
const okChat = async (p: string): Promise<ChatResult> => ({ ok: true, text: answer(p) });

beforeEach(() => {
  api = new FakeApi();
  prompts = [];
  progress = [];
});

describe('runTranslation – "Dịch"', () => {
  it('video mới: dịch tuần tự mọi chunk, PUT ngay sau mỗi chunk, kết thúc done', async () => {
    const chunks = splitChunks(job().lines);
    expect(chunks).toHaveLength(3);
    const r = await runTranslation(job(), 'translate', deps(okChat));
    expect(r).toEqual({ videoId: VID, status: 'done', total: 3 });
    expect(api.calls).toEqual([`GET ${VID}`, `INIT ${VID}`, `PUT ${VID} 0`, `PUT ${VID} 1`, `PUT ${VID} 2`, `FINISH ${VID} ok`]);
    expect(prompts.map(firstLine)).toEqual(chunks.map((c) => c.from));
    expect(prompts[0]).not.toContain('NGỮ CẢNH');
    expect(prompts[1]).toContain('NGỮ CẢNH');
    expect(prompts[1]).toContain(`[${chunks[0]!.to}] line ${chunks[0]!.to} => dòng ${chunks[0]!.to}`);
    expect(progress.map((p) => `${p.done}/${p.total}`)).toEqual(['0/3', '1/3', '2/3', '3/3']);
    expect(progress[1]!.cues![0]).toEqual({ start_ms: 0, end_ms: 1500, text: 'dòng 1' });
  });

  it('dịch tiếp: partial cùng mã nguồn -> chỉ dịch chunk còn thiếu, ngữ cảnh lấy từ backend', async () => {
    let n = 0;
    await runTranslation(job(), 'translate', deps(async (p) => (++n <= 2 ? okChat(p) : { ok: false, code: 'needs_user', reason: 'rate_limited', message: 'hết giới hạn' })));
    expect(api.videos.get(VID)!.status).toBe('partial');
    expect([...api.chunks.get(VID)!.keys()]).toEqual([0, 1]);

    api.calls = [];
    prompts = [];
    const r = await runTranslation(job(), 'translate', deps(okChat));
    expect(r.status).toBe('done');
    expect(api.calls).toEqual([`GET ${VID}`, `INIT ${VID}`, `PUT ${VID} 2`, `FINISH ${VID} ok`]);
    expect(prompts).toHaveLength(1);
    const c = splitChunks(job().lines);
    expect(firstLine(prompts[0]!)).toBe(c[2]!.from);
    expect(prompts[0]).toContain(`[${c[1]!.to}] line ${c[1]!.to} => dòng ${c[1]!.to}`);
  });

  it('nguồn đã đổi: xóa dữ liệu cũ và dịch lại từ chunk 0', async () => {
    let n = 0;
    await runTranslation(job(), 'translate', deps(async (p) => (++n <= 1 ? okChat(p) : { ok: false, code: 'needs_user', reason: 'cloudflare', message: 'captcha' })));
    api.calls = [];
    prompts = [];
    const r = await runTranslation(job({ sourceHash: 'hash-2', kind: 'manual' }), 'translate', deps(okChat));
    expect(r.status).toBe('done');
    expect(api.calls.slice(0, 3)).toEqual([`GET ${VID}`, `DELETE ${VID}`, `INIT ${VID}`]);
    expect(prompts).toHaveLength(3);
    expect(api.videos.get(VID)!.source_hash).toBe('hash-2');
  });

  it('total_chunks khác: xử lý như dịch lại', async () => {
    await api.initVideo(VID, { title: 't', channel: null, source_kind: 'manual', source_hash: 'hash-1', total_chunks: 5 });
    await api.putChunk(VID, 4, { src_from: 1, src_to: 1, source_lines: [], cues: [] });
    api.calls = [];
    await runTranslation(job(), 'translate', deps(okChat));
    expect(api.calls.slice(0, 3)).toEqual([`GET ${VID}`, `DELETE ${VID}`, `INIT ${VID}`]);
    expect([...api.chunks.get(VID)!.keys()]).toEqual([0, 1, 2]);
  });

  it('thành công ở lần thử lại', async () => {
    let n = 0;
    const d = deps(async (p) => (++n === 1 ? { ok: true, text: '[1] thiếu dòng' } : okChat(p)));
    const r = await runTranslation(job(), 'translate', d);
    expect(r.status).toBe('done');
    expect(prompts).toHaveLength(4);
    expect(d.sleep).toHaveBeenCalledWith(10_000); // nghỉ 5–15s với random 0.5
  });

  it('hết số lần thử: dừng, chunk sau không được gửi, báo lỗi tại chunk đó, partial', async () => {
    const d = deps(async (p) => (firstLine(p) === splitChunks(job().lines)[1]!.from ? { ok: false, code: 'timeout', message: 'quá 180 giây' } : okChat(p)));
    const r = await runTranslation(job(), 'translate', d);
    expect(r.status).toBe('partial');
    expect(r.error).toMatch(/^Chunk 2\/3: thất bại sau 3 lần thử.*quá 180 giây/);
    expect(prompts).toHaveLength(1 + MAX_ATTEMPTS);
    expect(api.calls).toEqual([`GET ${VID}`, `INIT ${VID}`, `PUT ${VID} 0`, `FINISH ${VID} error`]);
    expect(api.videos.get(VID)!.last_error).toBe(r.error);
  });

  it('kết quả sai định dạng cả 3 lần cũng dừng', async () => {
    const r = await runTranslation(job(), 'translate', deps(async () => ({ ok: true, text: 'Xin lỗi, tôi không thể.' })));
    expect(r).toMatchObject({ status: 'partial', error: expect.stringMatching(/Chunk 1\/3.*không hợp lệ/) });
    expect(prompts).toHaveLength(3);
  });

  it('cần thao tác người dùng: dừng ngay, không retry', async () => {
    const r = await runTranslation(job(), 'translate', deps(async () => ({ ok: false, code: 'needs_user', reason: 'not_logged_in', message: 'ChatGPT chưa đăng nhập' })));
    expect(prompts).toHaveLength(1);
    expect(r).toMatchObject({ status: 'partial', error: 'Chunk 1/3: ChatGPT chưa đăng nhập' });
  });

  it('chunk sau chỉ được gửi khi chunk trước hoàn tất', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    await runTranslation(job(), 'translate', deps(async (p) => {
      maxInFlight = Math.max(maxInFlight, ++inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return okChat(p);
    }));
    expect(maxInFlight).toBe(1);
  });

  it('ASR: dùng prompt và validator kiểu khoảng', async () => {
    const lines = makeLines(10);
    const r = await runTranslation(job({ kind: 'asr', lines }), 'translate', deps(async () => ({ ok: true, text: '```\n[1-3] a\n[4-5] b\n[6-10] c\n```' })));
    expect(r.status).toBe('done');
    expect(prompts[0]).toContain('[1] (1.5s) line 1');
    expect(api.chunks.get(VID)!.get(0)!.cues.map((c) => [c.from, c.to])).toEqual([[1, 3], [4, 5], [6, 10]]);
  });

  it('lỗi backend khi init: trả lỗi, không gọi ChatGPT', async () => {
    api.initVideo = async () => {
      throw new Error('API key không đúng (401)');
    };
    const r = await runTranslation(job(), 'translate', deps(okChat));
    expect(r).toMatchObject({ status: 'partial', error: 'API key không đúng (401)' });
    expect(prompts).toHaveLength(0);
  });
});

describe('runTranslation – "Dịch lại"', () => {
  it('DELETE chunks, init, dịch từ chunk 0', async () => {
    await runTranslation(job(), 'translate', deps(okChat));
    api.calls = [];
    prompts = [];
    const r = await runTranslation(job(), 'retranslate', deps(okChat));
    expect(r.status).toBe('done');
    expect(api.calls).toEqual([`DELETE ${VID}`, `INIT ${VID}`, `PUT ${VID} 0`, `PUT ${VID} 1`, `PUT ${VID} 2`, `FINISH ${VID} ok`]);
    expect(prompts).toHaveLength(3);
  });

  it('lỗi giữa chừng thì chỉ còn các chunk mới', async () => {
    await runTranslation(job(), 'translate', deps(async (p) => ({ ok: true, text: answer(p).replaceAll('dòng', 'CŨ') })));
    expect(api.videos.get(VID)!.status).toBe('done');
    let n = 0;
    const r = await runTranslation(job(), 'retranslate', deps(async (p) => (++n <= 2 ? okChat(p) : { ok: false, code: 'timeout', message: 'x' })));
    expect(r.status).toBe('partial');
    const left = api.chunks.get(VID)!;
    expect([...left.keys()]).toEqual([0, 1]);
    for (const c of left.values()) expect(c.cues.every((x) => x.text.startsWith('dòng'))).toBe(true);
  });
});
