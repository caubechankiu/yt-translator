/**
 * Integration test cho các route /api/videos/* với Postgres thật.
 * Cần TEST_DATABASE_URL trỏ tới database đã chạy migration (schema yt_translator).
 * Bỏ qua nếu không có biến này.
 */
import type { PutChunkRequest, VideoDetail } from '@yt/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

type Mod = Record<string, (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>>;
let videoRoute: Mod, listRoute: { GET: () => Promise<Response> }, chunksRoute: Mod, chunkRoute: Mod, finishRoute: Mod;
let healthRoute: { GET: () => Promise<Response> };
let sql: typeof import('@/lib/db').getSql extends () => infer S ? S : never;

const VID = 'aaaaaaaaaaa';
const VID2 = 'bbbbbbbbbbb';
const VID3 = 'ccccccccccc';
const ctx = (params: Record<string, string>) => ({ params: Promise.resolve(params) });
const body = (method: string, data?: unknown) =>
  new Request('http://x', { method, body: data === undefined ? undefined : JSON.stringify(data) });

const init = (id: string, total = 3, hash = 'h1') =>
  videoRoute.PUT!(
    body('PUT', { title: `Video ${id}`, channel: 'Kênh', source_kind: 'manual', source_hash: hash, total_chunks: total }),
    ctx({ id }),
  );
const chunk = (i: number): PutChunkRequest => ({
  src_from: i * 2 + 1,
  src_to: i * 2 + 2,
  source_lines: [
    { n: i * 2 + 1, start_ms: i * 10000, end_ms: i * 10000 + 4000, text: `en ${i * 2 + 1}` },
    { n: i * 2 + 2, start_ms: i * 10000 + 5000, end_ms: i * 10000 + 9000, text: `en ${i * 2 + 2}` },
  ],
  // cố ý đảo thứ tự để kiểm tra API sắp xếp theo thời gian trong chunk
  cues: [
    { from: i * 2 + 2, to: i * 2 + 2, start_ms: i * 10000 + 5000, end_ms: i * 10000 + 9000, text: `vi ${i * 2 + 2}` },
    { from: i * 2 + 1, to: i * 2 + 1, start_ms: i * 10000, end_ms: i * 10000 + 4000, text: `vi ${i * 2 + 1}` },
  ],
});
const put = (id: string, i: number, data: unknown = chunk(i)) =>
  chunkRoute.PUT!(body('PUT', data), ctx({ id, index: String(i) }));
const finish = (id: string, data: unknown) => finishRoute.POST!(body('POST', data), ctx({ id }));
const get = async (id: string) => videoRoute.GET!(body('GET'), ctx({ id }));
const getJson = async (id: string) => (await (await get(id)).json()) as VideoDetail;

d('API /api/videos (Postgres thật)', () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    videoRoute = (await import('@/app/api/videos/[id]/route')) as unknown as Mod;
    listRoute = await import('@/app/api/videos/route');
    chunksRoute = (await import('@/app/api/videos/[id]/chunks/route')) as unknown as Mod;
    chunkRoute = (await import('@/app/api/videos/[id]/chunks/[index]/route')) as unknown as Mod;
    finishRoute = (await import('@/app/api/videos/[id]/finish/route')) as unknown as Mod;
    healthRoute = await import('@/app/api/health/route');
    sql = (await import('@/lib/db')).getSql();
  });
  beforeEach(async () => {
    await sql`delete from yt_translator.videos`;
  });
  afterAll(async () => {
    await sql?.end();
  });

  it('health trả kết quả select 1', async () => {
    const res = await healthRoute.GET();
    expect(await res.json()).toEqual({ db: 'ok' });
  });

  describe('PUT /api/videos/:id', () => {
    it('video mới: tạo với translating, chưa có chunk', async () => {
      expect(await (await init(VID)).json()).toEqual({ status: 'translating' });
      const v = await getJson(VID);
      expect(v).toMatchObject({ status: 'translating', total_chunks: 3, chunk_indexes: [], cues: [], channel: 'Kênh' });
    });
    it('tiếp tục video partial: giữ chunk, chuyển translating', async () => {
      await init(VID);
      await put(VID, 0);
      await finish(VID, { ok: false, error: 'boom' });
      expect((await getJson(VID)).status).toBe('partial');
      await init(VID);
      const v = await getJson(VID);
      expect(v).toMatchObject({ status: 'translating', chunk_indexes: [0], last_error: null });
    });
    it('body sai trả 400, video_id sai trả 400', async () => {
      const bad = await videoRoute.PUT!(body('PUT', { title: '' }), ctx({ id: VID }));
      expect(bad.status).toBe(400);
      expect((await init('bad id')).status).toBe(400);
      const notJson = await videoRoute.PUT!(new Request('http://x', { method: 'PUT', body: '{' }), ctx({ id: VID }));
      expect(notJson.status).toBe(400);
    });
  });

  describe('DELETE /api/videos/:id/chunks', () => {
    it('xóa cả 5 chunk, đọc lại thấy 0 chunk', async () => {
      await init(VID, 5);
      for (let i = 0; i < 5; i++) await put(VID, i);
      const res = await chunksRoute.DELETE!(body('DELETE'), ctx({ id: VID }));
      expect(await res.json()).toEqual({ deleted: 5 });
      expect((await getJson(VID)).chunk_indexes).toEqual([]);
    });
  });

  describe('PUT /api/videos/:id/chunks/:index', () => {
    it('lưu chunk mới và đọc lại được', async () => {
      await init(VID);
      const res = await put(VID, 2);
      expect(await res.json()).toEqual({ status: 'translating', chunk_count: 1 });
      const v = await getJson(VID);
      expect(v.chunk_indexes).toEqual([2]);
      expect(v.cues.map((c) => c.text)).toEqual(['vi 5', 'vi 6']);
    });
    it('ghi đè chunk cùng chỉ số', async () => {
      await init(VID);
      await put(VID, 0);
      const c = chunk(0);
      c.cues = [{ ...c.cues[0]!, text: 'mới' }];
      await put(VID, 0, c);
      const v = await getJson(VID);
      expect(v.chunk_indexes).toEqual([0]);
      expect(v.cues.map((x) => x.text)).toEqual(['mới']);
    });
    it('chỉ số ngoài khoảng trả 400 và không lưu gì', async () => {
      await init(VID, 5);
      expect((await put(VID, 7)).status).toBe(400);
      expect((await put(VID, 5)).status).toBe(400);
      expect((await chunkRoute.PUT!(body('PUT', chunk(0)), ctx({ id: VID, index: '-1' }))).status).toBe(400);
      expect((await getJson(VID)).chunk_indexes).toEqual([]);
    });
    it('video chưa có trả 404', async () => {
      expect((await put(VID2, 0)).status).toBe(404);
    });
    it('body sai trả 400', async () => {
      await init(VID);
      expect((await put(VID, 0, { src_from: 1, src_to: 2, source_lines: [], cues: [] })).status).toBe(400);
    });
    it('lưu chunk cuối còn thiếu thì chuyển done', async () => {
      await init(VID, 3);
      await put(VID, 0);
      await put(VID, 2);
      expect((await getJson(VID)).status).toBe('translating');
      expect(await (await put(VID, 1)).json()).toEqual({ status: 'done', chunk_count: 3 });
      expect((await getJson(VID)).status).toBe('done');
    });
  });

  describe('POST /api/videos/:id/finish', () => {
    it('lượt dịch thất bại khi mới lưu một phần: partial + last_error', async () => {
      await init(VID, 3);
      await put(VID, 0);
      await put(VID, 1);
      const res = await finish(VID, { ok: false, error: 'Chunk 2: cần đăng nhập ChatGPT' });
      expect(await res.json()).toEqual({ status: 'partial' });
      expect(await getJson(VID)).toMatchObject({ status: 'partial', last_error: 'Chunk 2: cần đăng nhập ChatGPT' });
    });
    it('finish ok khi đủ chunk: done', async () => {
      await init(VID, 1);
      await put(VID, 0);
      expect(await (await finish(VID, { ok: true })).json()).toEqual({ status: 'done' });
    });
    it('finish ok nhưng chưa đủ chunk: partial', async () => {
      await init(VID, 2);
      await put(VID, 0);
      expect(await (await finish(VID, { ok: true })).json()).toEqual({ status: 'partial' });
    });
    it('video chưa có trả 404', async () => {
      expect((await finish(VID2, { ok: true })).status).toBe(404);
    });
  });

  describe('GET /api/videos/:id', () => {
    it('video done: toàn bộ cues theo thứ tự thời gian + ngữ cảnh mỗi chunk', async () => {
      await init(VID, 2);
      await put(VID, 1);
      await put(VID, 0);
      const v = await getJson(VID);
      expect(v.status).toBe('done');
      expect(v.cues.map((c) => c.text)).toEqual(['vi 1', 'vi 2', 'vi 3', 'vi 4']);
      expect(v.cues[0]).toEqual({ start_ms: 0, end_ms: 4000, text: 'vi 1' });
      expect(v.contexts['0']).toEqual([
        { from: 1, to: 1, en: 'en 1', vi: 'vi 1' },
        { from: 2, to: 2, en: 'en 2', vi: 'vi 2' },
      ]);
      expect(Object.keys(v.contexts)).toEqual(['0', '1']);
    });
    it('video partial: các dòng của chunk 0..1 và danh sách chỉ số chunk', async () => {
      await init(VID, 4);
      await put(VID, 0);
      await put(VID, 1);
      await finish(VID, { ok: false, error: 'x' });
      const v = await getJson(VID);
      expect(v).toMatchObject({ status: 'partial', chunk_indexes: [0, 1] });
      expect(v.cues).toHaveLength(4);
    });
    it('video chưa có trả 404', async () => {
      expect((await get(VID2)).status).toBe(404);
    });
  });

  describe('GET /api/videos', () => {
    it('chỉ video có chunk, cập nhật gần nhất đứng đầu', async () => {
      await init(VID, 2);
      await init(VID2, 2);
      await init(VID3, 2); // không có chunk -> không xuất hiện
      await put(VID, 0);
      await new Promise((r) => setTimeout(r, 20));
      await put(VID2, 0);
      let list = (await (await listRoute.GET()).json()).videos as { video_id: string }[];
      expect(list.map((v) => v.video_id)).toEqual([VID2, VID]);
      await new Promise((r) => setTimeout(r, 20));
      await put(VID, 1);
      list = (await (await listRoute.GET()).json()).videos;
      expect(list.map((v) => v.video_id)).toEqual([VID, VID2]);
      expect(list[0]).toMatchObject({ title: `Video ${VID}`, channel: 'Kênh', status: 'done' });
    });
  });
});
