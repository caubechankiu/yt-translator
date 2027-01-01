import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { ApiClient, ApiError } from '../src/lib/api';
import { fromBase64, toBase64 } from '../src/lib/base64';
import { TtsClient } from '../src/lib/tts';

let server: Server | null = null;
interface Seen {
  method: string;
  url: string;
  key: string | undefined;
  body: string;
}

/** Server HTTP thật trả lời theo `reply`. */
async function serve(reply: (r: Seen) => [number, unknown]) {
  const seen: Seen[] = [];
  server = createServer(async (req: IncomingMessage, res) => {
    let body = '';
    for await (const c of req) body += c;
    const r = { method: req.method!, url: req.url!, key: req.headers['x-api-key'] as string | undefined, body };
    seen.push(r);
    const [status, data] = reply(r);
    res.writeHead(status);
    res.end(data instanceof Uint8Array ? data : JSON.stringify(data));
  });
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen };
}
afterEach(() => {
  server?.close();
  server = null;
});

describe('TtsClient', () => {
  it('gửi key và videoId, đọc danh sách giọng', async () => {
    const { url, seen } = await serve((r) => (r.url === '/voices' ? [200, { voices: ['Hải Đăng'] }] : [202, {}]));
    const c = new TtsClient({ url: `${url}/`, apiKey: 'k' });
    expect(await c.voices()).toEqual(['Hải Đăng']);
    await c.synthesize('abc');
    expect(seen[1]).toEqual({ method: 'POST', url: '/synthesize', key: 'k', body: '{"videoId":"abc"}' });
  });
  it('service không chạy: hướng dẫn cách bật', async () => {
    const { url } = await serve(() => [200, {}]);
    await new Promise((r) => server!.close(r));
    await expect(new TtsClient({ url, apiKey: 'k' }).health()).rejects.toThrow('uv run --env-file .env yt-tts');
  });
  it('sai key và lỗi có chi tiết', async () => {
    const { url } = await serve((r) => (r.url === '/voices' ? [401, {}] : [400, { detail: 'Giọng “X” không có' }]));
    const c = new TtsClient({ url, apiKey: 'sai' });
    await expect(c.voices()).rejects.toThrow('API key');
    await expect(c.synthesize('abc')).rejects.toThrow('Giọng “X” không có');
  });
});

describe('ApiClient – lồng tiếng', () => {
  it('đúng method và đường dẫn', async () => {
    const audio = new Uint8Array([1, 2, 255]);
    const { url, seen } = await serve((r) => (r.url.endsWith('/audio') ? [200, audio] : [200, { status: 'processing' }]));
    const c = new ApiClient({ backendUrl: url, apiKey: 'k' });
    await c.getSource('v');
    await c.initDubbing('v', { source_hash: 'h', total_parts: 1, voice: 'x' });
    await c.putSentences('v', 0, { word_from: 0, word_to: 1, start_ms: 0, end_ms: 1, sentences: [] });
    await c.putScript('v', 0, { script: [] });
    await c.getScript('v', 0);
    await c.stopDubbing('v', 'lỗi');
    await c.deleteDubbing('v');
    expect(new Uint8Array(await c.getAudio('v', 2))).toEqual(audio);
    expect(seen.map((r) => `${r.method} ${r.url.replace('/api/videos/v', '')}`)).toEqual([
      'GET /source', 'PUT /dubbing', 'PUT /dubbing/parts/0/sentences', 'PUT /dubbing/parts/0/script',
      'GET /dubbing/parts/0/script', 'POST /dubbing/finish', 'DELETE /dubbing', 'GET /dubbing/parts/2/audio',
    ]);
    expect(seen.every((r) => r.key === 'k')).toBe(true);
  });
  it('404 khi đọc lồng tiếng là null; 409 giữ lý do của backend', async () => {
    const { url } = await serve((r) => (r.method === 'GET' ? [404, {}] : [409, { error: 'Lời gốc của video đã thay đổi' }]));
    const c = new ApiClient({ backendUrl: url, apiKey: 'k' });
    expect(await c.getDubbing('v')).toBeNull();
    const e = await c.initDubbing('v', { source_hash: 'h', total_parts: 1, voice: 'x' }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).message).toContain('Lời gốc của video đã thay đổi');
  });
});

it('base64 hai chiều với dữ liệu lớn', () => {
  const data = Uint8Array.from({ length: 200_000 }, (_, i) => i % 256);
  expect(fromBase64(toBase64(data.buffer))).toEqual(data);
});
