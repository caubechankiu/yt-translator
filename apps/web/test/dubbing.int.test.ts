/** Integration test cho các route lồng tiếng, cần TEST_DATABASE_URL (xem api.int.test.ts). */
import type { DubbingDetail, DubPartScript, VideoDetail } from '@yt/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { API_KEY_HEADER } from '@/lib/auth';
import { FakeStorage } from './fake-storage';

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
const routes: Record<string, Record<string, Handler>> = {};
let sql: ReturnType<typeof import('@/lib/db').getSql>;
let storage: FakeStorage;

const VID = 'ddddddddddd';
const NONE = 'eeeeeeeeeee';

async function call(method: string, route: string, data?: unknown, index?: number | string, id = VID) {
  const body = data instanceof FormData ? data : data === undefined ? undefined : JSON.stringify(data);
  const params: Record<string, string> = { id, ...(index === undefined ? {} : { index: String(index) }) };
  return routes[route]![method]!(new Request('http://x', { method, body }), { params: Promise.resolve(params) });
}
const ok = async <T>(res: Promise<Response>): Promise<T> => {
  const r = await res;
  expect(r.status).toBe(200);
  return (await r.json()) as T;
};

const video = (total = 2) =>
  call('PUT', 'video', { title: 'V', channel: null, source_kind: 'asr', source_hash: 'h1', total_chunks: total });
const chunk = (i: number) =>
  call(
    'PUT',
    'chunk',
    {
      src_from: i + 1,
      src_to: i + 2,
      // Dòng i+2 cũng có trong chunk kế tiếp, để kiểm tra mỗi dòng chỉ trả về một lần.
      source_lines: [i + 1, i + 2].map((n) => ({ n, start_ms: n * 1000, end_ms: n * 1000 + 900, text: `en ${n}` })),
      cues: [{ from: i + 1, to: i + 2, start_ms: 0, end_ms: 1, text: 'vi' }],
    },
    i,
  );
const doneVideo = async () => {
  await video();
  await chunk(0);
  await chunk(1);
};
const init = (over: object = {}) => call('PUT', 'dubbing', { source_hash: 'h1', total_parts: 2, voice: 'Hải Đăng', ...over });
const cues = (text: string) => [{ start_ms: 0, end_ms: 1000, text }];
const sentences = (i: number) =>
  call('PUT', 'sentences', { word_from: i * 10, word_to: i * 10 + 10, start_ms: i * 1000, end_ms: i * 1000 + 1000, sentences: cues(`s${i}`) }, i);
const script = async (i: number) =>
  (await ok<{ script_rev: string }>(call('PUT', 'script', { script: cues(`v${i}`) }, i))).script_rev;
const audio = (i: number, rev: string, size = 10) => {
  const f = new FormData();
  f.set('script_rev', rev);
  f.set('cues', JSON.stringify(cues(`c${i}`)));
  f.set('audio', new Blob([new Uint8Array(size).fill(i + 1)], { type: 'audio/webm' }), 'a.webm');
  return call('PUT', 'audio', f, i);
};
const get = () => ok<DubbingDetail>(call('GET', 'dubbing'));
/** Tạo đủ hai phần có audio. */
const full = async () => {
  await doneVideo();
  await init();
  for (const i of [0, 1]) {
    await sentences(i);
    await audio(i, await script(i));
  }
};

d('API lồng tiếng (Postgres thật)', () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const load = async (name: string, mod: Promise<unknown>) => void (routes[name] = (await mod) as Record<string, Handler>);
    await load('video', import('@/app/api/videos/[id]/route'));
    await load('chunks', import('@/app/api/videos/[id]/chunks/route'));
    await load('chunk', import('@/app/api/videos/[id]/chunks/[index]/route'));
    await load('source', import('@/app/api/videos/[id]/source/route'));
    await load('dubbing', import('@/app/api/videos/[id]/dubbing/route'));
    await load('finish', import('@/app/api/videos/[id]/dubbing/finish/route'));
    await load('sentences', import('@/app/api/videos/[id]/dubbing/parts/[index]/sentences/route'));
    await load('script', import('@/app/api/videos/[id]/dubbing/parts/[index]/script/route'));
    await load('audio', import('@/app/api/videos/[id]/dubbing/parts/[index]/audio/route'));
    sql = (await import('@/lib/db')).getSql();
  });
  beforeEach(async () => {
    await sql`delete from yt_translator.videos`;
    storage = new FakeStorage();
    (await import('@/lib/storage')).setStorage(storage);
  });
  afterAll(async () => {
    await sql?.end();
  });

  it('không có API key thì mọi endpoint lồng tiếng trả 401', async () => {
    const { proxy, config } = await import('@/proxy');
    const { NextRequest } = await import('next/server');
    process.env.API_KEY = 'k';
    expect(config.matcher).toBe('/api/:path*');
    for (const p of ['dubbing', 'source', 'dubbing/parts/0/audio']) {
      const u = `http://x/api/videos/${VID}/${p}`;
      expect(proxy(new NextRequest(u)).status).toBe(401);
      expect(proxy(new NextRequest(u, { headers: { [API_KEY_HEADER]: 'k' } })).status).toBe(200);
    }
  });

  describe('lời gốc', () => {
    it('mọi dòng, mỗi dòng một lần, theo thời gian', async () => {
      await doneVideo();
      const r = await ok<{ lines: { n: number }[] }>(call('GET', 'source'));
      expect(r).toMatchObject({ title: 'V', source_hash: 'h1' });
      expect(r.lines.map((l) => l.n)).toEqual([1, 2, 3]);
    });
    it('chưa done trả 409, chưa có video trả 404', async () => {
      await video();
      expect((await call('GET', 'source')).status).toBe(409);
      expect((await call('GET', 'source', undefined, undefined, NONE)).status).toBe(404);
    });
  });

  describe('khởi tạo và đọc', () => {
    it('video chưa done, sai mã nguồn: 409; chưa có lồng tiếng: 404; body sai: 400', async () => {
      await video();
      expect((await init()).status).toBe(409);
      await chunk(0);
      await chunk(1);
      expect((await init({ source_hash: 'khác' })).status).toBe(409);
      expect((await call('GET', 'dubbing')).status).toBe(404);
      expect((await init({ total_parts: 0 })).status).toBe(400);
      expect(await ok(init())).toEqual({ status: 'processing' });
    });
    it('làm tiếp giữ mọi kết quả đã lưu và xóa lỗi cũ', async () => {
      await doneVideo();
      await init();
      await sentences(0);
      await audio(0, await script(0));
      await sentences(1);
      expect(await ok(call('POST', 'finish', { error: 'Phần 2: hết giới hạn' }))).toEqual({ status: 'partial' });
      expect(await get()).toMatchObject({ status: 'partial', last_error: 'Phần 2: hết giới hạn' });
      await init();
      expect(await get()).toMatchObject({
        status: 'processing',
        last_error: null,
        parts: [
          { part_index: 0, has_script: true, has_audio: true, cues: cues('c0') },
          { part_index: 1, word_from: 10, word_to: 20, has_script: false, has_audio: false, cues: [] },
        ],
      });
    });
    it('đổi giọng: giữ lời, xóa audio, đổi phiên bản', async () => {
      await full();
      const before = (await get()).parts[0]!.script_rev;
      expect(await ok(init({ voice: 'Mai Anh' }))).toEqual({ status: 'processing' });
      const v = await get();
      expect(v.voice).toBe('Mai Anh');
      expect(v.parts.map((p) => [p.has_script, p.has_audio])).toEqual([[true, false], [true, false]]);
      expect(v.parts[0]!.script_rev).not.toBe(before);
      expect(storage.files.size).toBe(0);
      expect((await audio(0, before!)).status).toBe(409);
      expect((await get()).parts[0]!.has_audio).toBe(false);
    });
    it('nguồn đã đổi: làm lại từ đầu', async () => {
      await full();
      await init({ total_parts: 3 });
      expect(await get()).toMatchObject({ total_parts: 3, parts: [], status: 'processing' });
      expect(storage.files.size).toBe(0);
    });
  });

  describe('lưu từng phần', () => {
    it('đủ audio thì done, tải được từng phần', async () => {
      await doneVideo();
      await init();
      await sentences(0);
      const rev = await script(0);
      expect(await ok<DubPartScript>(call('GET', 'script', undefined, 0))).toMatchObject({
        voice: 'Hải Đăng', start_ms: 0, end_ms: 1000, sentences: cues('s0'), script: cues('v0'), script_rev: rev,
      });
      expect(await ok(audio(0, rev))).toEqual({ status: 'processing' });
      expect((await call('GET', 'audio', undefined, 1)).status).toBe(404);
      await sentences(1);
      expect(await ok(audio(1, await script(1)))).toEqual({ status: 'done' });
      const res = await call('GET', 'audio', undefined, 1);
      expect(res.headers.get('content-type')).toBe('audio/webm');
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array(10).fill(2));
    });
    it('ghi lại một bước làm mất các bước sau trong cùng phần', async () => {
      await full();
      await script(1);
      let v = await get();
      expect(v.status).toBe('processing');
      expect(v.parts.map((p) => p.has_audio)).toEqual([true, false]);
      expect((await call('GET', 'audio', undefined, 1)).status).toBe(404);
      await sentences(0);
      v = await get();
      expect(v.parts[0]).toMatchObject({ has_script: false, has_audio: false, script_rev: null });
      expect(storage.files.size).toBe(0);
    });
    it('chỉ số sai trả 400, lưu lời khi chưa ghép trả 409, body sai trả 400', async () => {
      await doneVideo();
      await init();
      expect((await sentences(2)).status).toBe(400);
      expect((await call('PUT', 'script', { script: cues('x') }, 'abc')).status).toBe(400);
      expect((await call('PUT', 'script', { script: cues('x') }, 0)).status).toBe(409);
      await sentences(0);
      expect((await call('PUT', 'script', { script: [] }, 0)).status).toBe(400);
      expect((await audio(0, 'không-phải-uuid')).status).toBe(400);
    });
    it('audio quá 4 MB trả 413, đúng 4 MB thì nhận', async () => {
      await doneVideo();
      await init();
      await sentences(0);
      const rev = await script(0);
      expect((await audio(0, rev, 4 * 1024 * 1024 + 1)).status).toBe(413);
      expect(storage.files.size).toBe(0);
      expect((await audio(0, rev, 4 * 1024 * 1024)).status).toBe(200);
    });
    it('giọng đổi đúng lúc đang tải file lên: 409 và không để lại file', async () => {
      await doneVideo();
      await init();
      await sentences(0);
      const rev = await script(0);
      storage.afterPut = () => init({ voice: 'Mai Anh' });
      expect((await audio(0, rev)).status).toBe(409);
      expect(storage.files.size).toBe(0);
      expect((await get()).parts[0]!.has_audio).toBe(false);
    });
  });

  describe('xóa', () => {
    it('xóa lồng tiếng: 404, không còn file, phụ đề còn nguyên', async () => {
      await full();
      expect(await ok(call('DELETE', 'dubbing'))).toEqual({ deleted: true });
      expect((await call('GET', 'dubbing')).status).toBe(404);
      expect(storage.files.size).toBe(0);
      expect((await ok<VideoDetail>(call('GET', 'video'))).chunk_indexes).toEqual([0, 1]);
    });
    it('dọn file lỗi thì dữ liệu vẫn bị xóa, lần xóa sau dọn nốt', async () => {
      await full();
      storage.failing = true;
      expect((await call('DELETE', 'dubbing')).status).toBe(200);
      expect(storage.files.size).toBe(2);
      storage.failing = false;
      expect(await ok(call('DELETE', 'dubbing'))).toEqual({ deleted: false });
      expect(storage.files.size).toBe(0);
    });
    it('xóa bản dịch thì xóa cả lồng tiếng và audio', async () => {
      await full();
      expect(await ok(call('DELETE', 'chunks'))).toEqual({ deleted: 2 });
      expect((await call('GET', 'dubbing')).status).toBe(404);
      expect(storage.files.size).toBe(0);
    });
    it('xóa bản dịch của video không có lồng tiếng không cần Storage', async () => {
      await doneVideo();
      (await import('@/lib/storage')).setStorage(null);
      expect(await ok(call('DELETE', 'chunks'))).toEqual({ deleted: 2 });
    });
  });
});
