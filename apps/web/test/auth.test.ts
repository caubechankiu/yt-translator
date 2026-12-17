import { NextRequest } from 'next/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { isValidApiKey } from '@/lib/auth';
import { config, proxy } from '@/proxy';

beforeAll(() => {
  process.env.API_KEY = 'secret-key-123';
});

const req = (headers: Record<string, string> = {}) =>
  new NextRequest('https://example.com/api/videos', { headers });

describe('proxy x-api-key', () => {
  it('thiếu key trả 401', async () => {
    const res = proxy(req());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthorized' });
  });
  it('sai key trả 401', () => {
    expect(proxy(req({ 'x-api-key': 'wrong' })).status).toBe(401);
    expect(proxy(req({ 'x-api-key': 'secret-key-1234' })).status).toBe(401);
  });
  it('đúng key thì đi tiếp', () => {
    const res = proxy(req({ 'x-api-key': 'secret-key-123' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });
  it('áp dụng cho /api/*', () => {
    expect(config.matcher).toBe('/api/:path*');
  });
  it('server chưa cấu hình API_KEY thì từ chối mọi key', () => {
    expect(isValidApiKey('', '')).toBe(false);
    expect(isValidApiKey('x', undefined)).toBe(false);
  });
});
