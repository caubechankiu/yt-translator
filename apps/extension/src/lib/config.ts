import { DEFAULT_TTS_URL, DEFAULT_VOICE } from './tts';

export type ChatTabMode = 'background' | 'window' | 'debug';

export interface ExtConfig {
  backendUrl: string;
  apiKey: string;
  /** `background`: tab không active; `window`: tab active trong cửa sổ riêng thu nhỏ (khi tab nền bị chậm);
   *  `debug`: cửa sổ hiện rõ, giữ lại tab khi lỗi để xem/inspect. */
  chatTabMode: ChatTabMode;
  /** Service tạo giọng trên máy này. */
  ttsUrl: string;
  voice: string;
}

export const DEFAULT_CONFIG: ExtConfig = {
  backendUrl: '',
  apiKey: '',
  chatTabMode: 'background',
  ttsUrl: DEFAULT_TTS_URL,
  voice: DEFAULT_VOICE,
};

export async function getConfig(): Promise<ExtConfig> {
  const v = (await chrome.storage.local.get(Object.keys(DEFAULT_CONFIG) as (keyof ExtConfig)[])) as Partial<ExtConfig>;
  return { ...DEFAULT_CONFIG, ...v };
}

export async function setConfig(c: Partial<ExtConfig>): Promise<void> {
  await chrome.storage.local.set(c);
}

/** Chuẩn hóa URL backend: bỏ dấu `/` cuối; trả null nếu không phải http(s). */
export function normalizeBackendUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}
