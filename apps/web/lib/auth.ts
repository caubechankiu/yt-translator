import { createHash, timingSafeEqual } from 'node:crypto';

export const API_KEY_HEADER = 'x-api-key';

/** So sánh API key với thời gian hằng (băm trước để hai chuỗi luôn cùng độ dài). */
export function isValidApiKey(provided: string | null | undefined, expected = process.env.API_KEY): boolean {
  if (!provided || !expected) return false;
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}
