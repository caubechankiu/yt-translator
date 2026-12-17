import { ApiClient } from '../../src/lib/api';
import { getConfig, normalizeBackendUrl, setConfig, type ChatTabMode } from '../../src/lib/config';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const urlEl = $<HTMLInputElement>('backendUrl');
const keyEl = $<HTMLInputElement>('apiKey');
const modeEl = $<HTMLSelectElement>('chatTabMode');
const statusEl = $<HTMLDivElement>('status');

const status = (text: string, ok: boolean) => {
  statusEl.textContent = text;
  statusEl.className = ok ? 'ok' : 'err';
};

void getConfig().then((c) => {
  urlEl.value = c.backendUrl;
  keyEl.value = c.apiKey;
  modeEl.value = c.chatTabMode;
});

/** Xin quyền truy cập domain backend nếu chưa có trong host_permissions. */
async function ensureHostPermission(url: string): Promise<boolean> {
  const origins = [`${new URL(url).origin}/*`];
  if (await chrome.permissions.contains({ origins })) return true;
  return chrome.permissions.request({ origins });
}

$<HTMLFormElement>('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const backendUrl = normalizeBackendUrl(urlEl.value);
  if (!backendUrl) return status('URL backend không hợp lệ', false);
  if (!(await ensureHostPermission(backendUrl))) return status('Chưa được cấp quyền truy cập domain backend', false);
  await setConfig({ backendUrl, apiKey: keyEl.value.trim(), chatTabMode: modeEl.value as ChatTabMode });
  status('Đã lưu cấu hình', true);
});

$<HTMLButtonElement>('test').addEventListener('click', async () => {
  const backendUrl = normalizeBackendUrl(urlEl.value);
  if (!backendUrl) return status('URL backend không hợp lệ', false);
  if (!(await ensureHostPermission(backendUrl))) return status('Chưa được cấp quyền truy cập domain backend', false);
  try {
    const r = await new ApiClient({ backendUrl, apiKey: keyEl.value.trim() }).health();
    status(`Kết nối tốt (database: ${r.db})`, true);
  } catch (err) {
    status((err as Error).message, false);
  }
});
