import { ApiClient } from '../../src/lib/api';
import { getConfig, normalizeBackendUrl, setConfig, type ChatTabMode } from '../../src/lib/config';
import { TtsClient } from '../../src/lib/tts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const urlEl = $<HTMLInputElement>('backendUrl');
const keyEl = $<HTMLInputElement>('apiKey');
const modeEl = $<HTMLSelectElement>('chatTabMode');
const ttsEl = $<HTMLInputElement>('ttsUrl');
const voiceEl = $<HTMLSelectElement>('voice');
const voiceNoteEl = $<HTMLElement>('voiceNote');
const statusEl = $<HTMLDivElement>('status');

const status = (text: string, ok: boolean) => {
  statusEl.textContent = text;
  statusEl.className = ok ? 'ok' : 'err';
};

void getConfig().then((c) => {
  urlEl.value = c.backendUrl;
  keyEl.value = c.apiKey;
  modeEl.value = c.chatTabMode;
  ttsEl.value = c.ttsUrl;
  void loadVoices(c.voice);
});

/** Lấy danh sách giọng từ service. Service không chạy thì chỉ giữ giọng đang chọn. */
async function loadVoices(selected: string) {
  let voices = [selected];
  voiceNoteEl.textContent = 'Đang tải danh sách giọng…';
  try {
    voices = await new TtsClient({ url: ttsEl.value, apiKey: keyEl.value.trim() }).voices();
    voiceNoteEl.textContent = voices.includes(selected) ? '' : `Giọng “${selected}” không còn trong danh sách, hãy chọn giọng khác.`;
  } catch (e) {
    voiceNoteEl.textContent = (e as Error).message;
  }
  voiceEl.replaceChildren(...voices.map((v) => new Option(v, v, false, v === selected)));
}
ttsEl.addEventListener('change', () => void loadVoices(voiceEl.value));
keyEl.addEventListener('change', () => void loadVoices(voiceEl.value));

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
  const ttsUrl = normalizeBackendUrl(ttsEl.value);
  if (!ttsUrl) return status('URL service tạo giọng không hợp lệ', false);
  if (!(await ensureHostPermission(ttsUrl))) return status('Chưa được cấp quyền truy cập service tạo giọng', false);
  await setConfig({
    backendUrl,
    apiKey: keyEl.value.trim(),
    chatTabMode: modeEl.value as ChatTabMode,
    ttsUrl,
    voice: voiceEl.value,
  });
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
