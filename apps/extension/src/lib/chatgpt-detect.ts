import { TEXT_PATTERNS } from './chatgpt-selectors';
import type { NeedsUserReason } from './chat-types';

export interface PageSignals {
  /** Văn bản trên trang, đã loại nội dung hội thoại. */
  text: string;
  /** `document.title`. */
  title?: string;
  hasLoginButton: boolean;
  hasChallenge: boolean;
  hasInput: boolean;
}

/** Nhận diện trạng thái cần người dùng xử lý từ tín hiệu trên trang. */
export function detectNeedsUser(s: PageSignals): NeedsUserReason | null {
  if (
    s.hasChallenge ||
    TEXT_PATTERNS.cloudflare.some((r) => r.test(s.text)) ||
    TEXT_PATTERNS.challengeTitle.some((r) => r.test(s.title ?? ''))
  ) {
    return 'cloudflare';
  }
  if (TEXT_PATTERNS.rate_limited.some((r) => r.test(s.text))) return 'rate_limited';
  // Nút đăng nhập + không có ô nhập, hoặc có thông báo yêu cầu đăng nhập.
  if ((s.hasLoginButton && !s.hasInput) || TEXT_PATTERNS.not_logged_in.some((r) => r.test(s.text))) {
    return 'not_logged_in';
  }
  // Có nút đăng nhập: chat tạm thời không dùng được khi chưa đăng nhập.
  if (s.hasLoginButton) return 'not_logged_in';
  return null;
}
