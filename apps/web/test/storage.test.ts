import { describe, expect, it } from 'vitest';
import { SupabaseStorage } from '@/lib/storage';

interface Call {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: unknown;
}

function setup(reply: (c: Call) => Response, serviceRoleKey = 'eyJkey') {
  const calls: Call[] = [];
  const storage = new SupabaseStorage({
    url: 'https://x.supabase.co/',
    serviceRoleKey,
    bucket: 'dubbing',
    fetch: (async (url: string, init: RequestInit = {}) => {
      const c: Call = {
        method: init.method ?? 'GET',
        path: url.replace('https://x.supabase.co/storage/v1/object/', ''),
        headers: init.headers as Record<string, string>,
        body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body,
      };
      calls.push(c);
      return reply(c);
    }) as typeof fetch,
  });
  return { storage, calls };
}

describe('SupabaseStorage', () => {
  it('lưu file, cho phép ghi đè', async () => {
    const { storage, calls } = setup(() => Response.json({}));
    await storage.put('v/r/0.webm', new Uint8Array([1]));
    expect(calls[0]).toMatchObject({ method: 'POST', path: 'dubbing/v/r/0.webm', headers: { 'x-upsert': 'true', authorization: 'Bearer eyJkey' } });
  });
  it('key kiểu mới chỉ gửi ở header apikey', async () => {
    const { storage, calls } = setup(() => Response.json({}), 'sb_secret_x');
    await storage.put('a', new Uint8Array([1]));
    expect(calls[0]!.headers.apikey).toBe('sb_secret_x');
    expect(calls[0]!.headers.authorization).toBeUndefined();
  });
  it('tải file; không có file thì trả null; lỗi khác thì ném lỗi', async () => {
    expect(await setup(() => new Response(new Uint8Array([7]))).storage.get('a')).toEqual(new Uint8Array([7]));
    expect(await setup(() => Response.json({ statusCode: '404' }, { status: 400 })).storage.get('a')).toBeNull();
    await expect(setup(() => new Response('hỏng', { status: 500 })).storage.get('a')).rejects.toThrow('500');
  });
  it('xóa theo tiền tố: đi vào thư mục con và qua nhiều trang', async () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ name: `${i}.webm`, id: `id${i}` }));
    const { storage, calls } = setup((c) => {
      if (c.method === 'DELETE') return Response.json([]);
      const { prefix, offset } = c.body as { prefix: string; offset: number };
      if (prefix === 'v') return Response.json([{ name: 'r1', id: null }]);
      return Response.json(offset === 0 ? many : [{ name: '100.webm', id: 'x' }]);
    });
    await storage.removePrefix('v');
    const { prefixes } = calls.at(-1)!.body as { prefixes: string[] };
    expect(prefixes).toHaveLength(101);
    expect(prefixes[100]).toBe('v/r1/100.webm');
  });
  it('không có file nào thì không gọi xóa', async () => {
    const { storage, calls } = setup(() => Response.json([]));
    await storage.removePrefix('v');
    expect(calls.map((c) => c.method)).toEqual(['POST']);
  });
});
