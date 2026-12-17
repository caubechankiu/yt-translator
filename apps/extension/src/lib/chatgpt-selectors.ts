/**
 * TẤT CẢ selector và chuỗi nhận diện dùng để điều khiển ChatGPT web nằm ở đây.
 * Khi ChatGPT đổi giao diện, chỉ cần sửa file này (xem README).
 */
export const CHATGPT_URL = 'https://chatgpt.com/?temporary-chat=true';

export const SEL = {
  /** Ô nhập prompt (editor ProseMirror; các selector sau là dự phòng khi ChatGPT đổi giao diện). */
  input: [
    '#prompt-textarea',
    '[data-testid="composer-input"] [contenteditable="true"]',
    'form [contenteditable="true"].ProseMirror',
    '[contenteditable="true"].ProseMirror',
    'textarea[name="prompt-textarea"]',
    'form [contenteditable="true"][role="textbox"]',
    'form textarea',
  ].join(', '),
  /** Nút gửi. */
  sendButton: [
    'button[data-testid="send-button"]',
    'button#composer-submit-button[aria-label*="Send" i]',
    'button#composer-submit-button[aria-label*="Gửi" i]',
    'form button[type="submit"][aria-label*="Send" i]',
    'form button[aria-label*="Send prompt" i]',
    'form button[aria-label*="Send message" i]',
    'form button[aria-label*="Gửi" i]',
  ].join(', '),
  /** Tin nhắn của người dùng (để xác nhận prompt đã được gửi). */
  userMessage: '[data-message-author-role="user"]',
  /** Nút dừng khi đang trả lời. */
  stopButton: [
    'button[data-testid="stop-button"]',
    'form button[aria-label*="Stop" i]',
    'form button[aria-label*="Dừng" i]',
  ].join(', '),
  /** Tin nhắn của assistant. */
  assistantMessage: '[data-message-author-role="assistant"], [data-turn="assistant"]:not(:has([data-message-author-role]))',
  /** Mọi tin nhắn (để loại khỏi văn bản khi nhận diện thông báo lỗi). */
  anyMessage: '[data-message-author-role]',
  /** Phần code trong khối code của câu trả lời. */
  codeBlock: 'pre code, code[data-language]',
  /** Khối code (dự phòng khi không có thẻ code). */
  preBlock: 'pre',
  /** Dấu hiệu chưa đăng nhập. */
  loginButton: 'button[data-testid="login-button"], a[href*="/auth/login"], button[data-testid="welcome-login-button"]',
  /** Dấu hiệu Cloudflare challenge. */
  challenge: [
    '#challenge-form',
    '#challenge-running',
    '#cf-challenge-running',
    '.cf-turnstile',
    'iframe[src*="challenges.cloudflare.com"]',
    // Trang challenge mới chỉ có script orchestrate (trang thường cũng có script /cdn-cgi/challenge-platform/scripts/jsd, không khớp).
    'script[src*="/cdn-cgi/challenge-platform/"][src*="orchestrate"]',
  ].join(', '),
} as const;

/** Mẫu văn bản (trên trang, ngoài nội dung hội thoại) cho các trạng thái cần người dùng xử lý. */
export const TEXT_PATTERNS = {
  rate_limited: [
    /you['’]ve (hit|reached) (the|your)( free( plan)?)? limit/i,
    /you['’]ve reached (our|the) limit of messages/i,
    /usage cap/i,
    /too many requests/i,
    /rate limit (reached|exceeded)/i,
    /bạn đã đạt (đến )?giới hạn/i,
  ],
  /** So với `document.title`. */
  challengeTitle: [/^just a moment/i, /^attention required/i, /^một chút thôi/i],
  cloudflare: [/verify you are human/i, /checking (if the site connection is secure|your browser)/i, /xác minh bạn là con người/i],
  not_logged_in: [/log in to (use|access|continue)/i, /please log in/i, /đăng nhập để tiếp tục/i],
} as const;

/** Thời gian chờ (ms). */
export const TIMEOUTS = {
  /** Chờ ô nhập xuất hiện. */
  input: 30_000,
  /** Chờ nút gửi bấm được. */
  sendButton: 10_000,
  /** Chờ tin nhắn assistant đầu tiên. */
  firstToken: 60_000,
  /** Tổng thời gian chờ trả lời xong (tính từ lúc gửi). */
  answer: 180_000,
  /** Nội dung phải giữ nguyên bao lâu thì coi là xong. */
  stable: 3_000,
  /** Chu kỳ kiểm tra. */
  poll: 400,
} as const;
