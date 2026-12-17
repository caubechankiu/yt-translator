import { describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiError } from '../src/lib/api';

const ok = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

function client(impl: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => impl(String(url), init ?? {}));
  return { api: new ApiClient({ backendUrl: 'https://be.example.com/', apiKey: 'k1', fetch: f as typeof fetch }), f };
}

describe('ApiClient', () => {
  it('gửi header x-api-key và JSON body', async () => {
    const { api, f } = client(() => ok({ status: 'translating' }));
    await api.initVideo('abcdefghijk', {
      title: 't',
      channel: null,
      source_kind: 'asr',
      source_hash: 'h',
      total_chunks: 2,
    });
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('https://be.example.com/api/videos/abcdefghijk');
    expect(init!.method).toBe('PUT');
    expect((init!.headers as Record<string, string>)['x-api-key']).toBe('k1');
    expect(JSON.parse(init!.body as string)).toMatchObject({ total_chunks: 2 });
  });

  it('đúng method và path cho từng endpoint', async () => {
    const { api, f } = client(() => ok({}));
    await api.deleteChunks('abcdefghijk');
    await api.putChunk('abcdefghijk', 3, { src_from: 1, src_to: 1, source_lines: [], cues: [] });
    await api.finish('abcdefghijk', { ok: false, error: 'x' });
    expect(f.mock.calls.map(([u, i]) => `${i!.method} ${u}`)).toEqual([
      'DELETE https://be.example.com/api/videos/abcdefghijk/chunks',
      'PUT https://be.example.com/api/videos/abcdefghijk/chunks/3',
      'POST https://be.example.com/api/videos/abcdefghijk/finish',
    ]);
  });

  it('401 -> ApiError unauthorized', async () => {
    const { api } = client(() => ok({ error: 'unauthorized' }, 401));
    await expect(api.finish('x', { ok: true })).rejects.toMatchObject({ code: 'unauthorized', status: 401 });
  });

  it('getVideo: 404 -> null, các route khác 404 -> ApiError', async () => {
    const { api } = client(() => ok({ error: 'not_found' }, 404));
    expect(await api.getVideo('abcdefghijk')).toBeNull();
    await expect(api.finish('abcdefghijk', { ok: true })).rejects.toMatchObject({ code: 'not_found' });
  });

  it('400 -> ApiError bad_request kèm thông báo server', async () => {
    const { api } = client(() => ok({ error: 'chunk_index nằm ngoài khoảng' }, 400));
    const e = await api.putChunk('x', 9, { src_from: 1, src_to: 1, source_lines: [], cues: [] }).catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ code: 'bad_request', status: 400 });
    expect(e.message).toContain('chunk_index nằm ngoài khoảng');
  });

  it('500 và lỗi mạng', async () => {
    await expect(client(() => new Response('oops', { status: 500 })).api.health()).rejects.toMatchObject({
      code: 'server',
      status: 500,
    });
    await expect(
      client(() => {
        throw new TypeError('Failed to fetch');
      }).api.health(),
    ).rejects.toMatchObject({ code: 'network' });
  });

  it('chưa cấu hình thì không gọi fetch', async () => {
    const f = vi.fn();
    const api = new ApiClient({ backendUrl: '', apiKey: '', fetch: f as unknown as typeof fetch });
    await expect(api.health()).rejects.toMatchObject({ code: 'not_configured' });
    expect(f).not.toHaveBeenCalled();
  });
});
