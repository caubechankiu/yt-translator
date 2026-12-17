export type NeedsUserReason = 'not_logged_in' | 'cloudflare' | 'rate_limited';

export type ChatErrorCode =
  /** Cần người dùng xử lý: không retry, dừng lượt dịch. */
  | 'needs_user'
  /** Không tìm thấy phần tử (ChatGPT có thể đã đổi giao diện). */
  | 'selector'
  | 'timeout'
  | 'empty'
  /** Không mở/kết nối được tab ChatGPT. */
  | 'tab';

export type ChatResult =
  | { ok: true; text: string }
  | { ok: false; code: ChatErrorCode; reason?: NeedsUserReason; message: string };

export const NEEDS_USER_MESSAGE: Record<NeedsUserReason, string> = {
  not_logged_in: 'ChatGPT chưa đăng nhập. Hãy đăng nhập chatgpt.com rồi bấm "Dịch" để dịch tiếp.',
  cloudflare: 'ChatGPT yêu cầu xác minh captcha (Cloudflare). Hãy mở chatgpt.com, xác minh rồi bấm "Dịch" để dịch tiếp.',
  rate_limited: 'ChatGPT báo hết giới hạn tin nhắn. Hãy chờ một lúc rồi bấm "Dịch" để dịch tiếp.',
};
