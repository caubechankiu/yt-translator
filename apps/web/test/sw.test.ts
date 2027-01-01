import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';

it('service worker không chặn hay lưu đệm API lồng tiếng và audio', () => {
  const handlers: Record<string, (e: unknown) => void> = {};
  const self = { addEventListener: (n: string, h: (e: unknown) => void) => void (handlers[n] = h), location: { origin: 'https://x' } };
  const caches = { match: vi.fn(async () => ({})), open: vi.fn() };
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { self, caches, URL, fetch: vi.fn() });
  const handled = (path: string) => {
    const respondWith = vi.fn();
    handlers.fetch!({ request: { method: 'GET', url: `https://x${path}`, mode: 'cors' }, respondWith });
    return respondWith.mock.calls.length > 0;
  };
  expect(handled('/icon-192.png')).toBe(true);
  expect(handled('/api/videos/a/dubbing')).toBe(false);
  expect(handled('/api/videos/a/dubbing/parts/0/audio')).toBe(false);
});
