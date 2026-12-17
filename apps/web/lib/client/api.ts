'use client';

import type { ListVideosResponse, VideoDetail } from '@yt/shared';

const KEY = 'yt-vi-api-key';
export const UNAUTHORIZED_EVENT = 'yt-vi-unauthorized';

export const getApiKey = () => (typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY));
export const setApiKey = (k: string) => localStorage.setItem(KEY, k);
export const clearApiKey = () => localStorage.removeItem(KEY);

export class UnauthorizedError extends Error {}
export class NotFoundError extends Error {}

/** Gọi API cùng origin kèm `x-api-key`. Gặp 401 thì xóa key và báo để hiện lại màn hình nhập key. */
export async function apiGet<T>(path: string): Promise<T> {
  const key = getApiKey();
  if (!key) {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    throw new UnauthorizedError('Chưa có API key');
  }
  const res = await fetch(path, { headers: { 'x-api-key': key }, cache: 'no-store' });
  if (res.status === 401) {
    clearApiKey();
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    throw new UnauthorizedError('API key không đúng');
  }
  if (res.status === 404) throw new NotFoundError('Không tìm thấy');
  if (!res.ok) throw new Error(`Lỗi máy chủ (${res.status})`);
  return (await res.json()) as T;
}

export const fetchVideos = () => apiGet<ListVideosResponse>('/api/videos').then((r) => r.videos);

/** null nếu video chưa có trên backend. */
export async function fetchVideo(id: string): Promise<VideoDetail | null> {
  try {
    return await apiGet<VideoDetail>(`/api/videos/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof NotFoundError) return null;
    throw e;
  }
}
