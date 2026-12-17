import { describe, expect, it } from 'vitest';
import { detectNeedsUser, type PageSignals } from '../src/lib/chatgpt-detect';

const base: PageSignals = { text: 'ChatGPT\nNew chat\nTemporary Chat', hasLoginButton: false, hasChallenge: false, hasInput: true };

describe('detectNeedsUser', () => {
  it('trang bình thường -> null', () => {
    expect(detectNeedsUser(base)).toBeNull();
  });
  it('chưa đăng nhập', () => {
    expect(detectNeedsUser({ ...base, hasLoginButton: true, hasInput: false })).toBe('not_logged_in');
    expect(detectNeedsUser({ ...base, hasLoginButton: true })).toBe('not_logged_in');
    expect(detectNeedsUser({ ...base, text: 'Please log in to continue' })).toBe('not_logged_in');
  });
  it('Cloudflare challenge', () => {
    expect(detectNeedsUser({ ...base, hasChallenge: true, hasInput: false })).toBe('cloudflare');
    expect(detectNeedsUser({ ...base, text: 'Verify you are human by completing the action below.' })).toBe('cloudflare');
    expect(detectNeedsUser({ ...base, text: 'Checking if the site connection is secure' })).toBe('cloudflare');
    expect(detectNeedsUser({ ...base, text: '', hasInput: false, title: 'Just a moment...' })).toBe('cloudflare');
    expect(detectNeedsUser({ ...base, title: 'ChatGPT' })).toBeNull();
  });
  it('hết giới hạn', () => {
    expect(detectNeedsUser({ ...base, text: "You've hit the free plan limit for GPT-5." })).toBe('rate_limited');
    expect(detectNeedsUser({ ...base, text: "You’ve reached our limit of messages per hour." })).toBe('rate_limited');
    expect(detectNeedsUser({ ...base, text: 'Too many requests in 1 hour. Try again later.' })).toBe('rate_limited');
  });
});
