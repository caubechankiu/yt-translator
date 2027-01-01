export const DEFAULT_TTS_URL = 'http://localhost:8765';
export const DEFAULT_VOICE = 'Giọng của tôi';

export const TTS_START_HINT =
  'Service tạo giọng chưa chạy. Mở Terminal, vào thư mục apps/tts và chạy: uv run --env-file .env yt-tts';

/** Giọng lần đầu có thể phải chờ nạp model. */
const VOICES_TIMEOUT_MS = 60_000;
const TIMEOUT_MS = 30_000;
const HEALTH_TIMEOUT_MS = 3_000;

export interface TtsStatus {
  running: string | null;
  queue: string[];
}

/** Client gọi service tạo giọng trên máy này (`apps/tts`). */
export class TtsClient {
  private readonly base: string;
  private readonly f: typeof fetch;

  constructor(private readonly opts: { url: string; apiKey: string; fetch?: typeof fetch }) {
    this.base = opts.url.replace(/\/+$/, '');
    this.f = opts.fetch ?? ((...a) => fetch(...a));
  }

  private async req<T>(method: string, path: string, timeout: number, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await this.f(`${this.base}${path}`, {
        method,
        headers: {
          'x-api-key': this.opts.apiKey,
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeout),
      });
    } catch (e) {
      if ((e as Error).name === 'TimeoutError') throw new Error('Service tạo giọng không trả lời');
      throw new Error(TTS_START_HINT);
    }
    if (res.ok) return (await res.json()) as T;
    if (res.status === 401) throw new Error('Service tạo giọng từ chối API key. API_KEY trong apps/tts/.env phải giống API key của extension.');
    const detail = ((await res.json().catch(() => null)) as { detail?: unknown } | null)?.detail;
    throw new Error(`Service tạo giọng: ${typeof detail === 'string' ? detail : `lỗi ${res.status}`}`);
  }

  async health(): Promise<void> {
    await this.req('GET', '/health', HEALTH_TIMEOUT_MS);
  }

  async voices(): Promise<string[]> {
    return (await this.req<{ voices: string[] }>('GET', '/voices', VOICES_TIMEOUT_MS)).voices;
  }

  status(): Promise<TtsStatus> {
    return this.req('GET', '/status', HEALTH_TIMEOUT_MS);
  }

  /** Đánh thức service: tạo giọng cho mọi phần đã có lời mà chưa có audio. */
  async synthesize(videoId: string): Promise<void> {
    await this.req('POST', '/synthesize', VOICES_TIMEOUT_MS, { videoId });
  }
}
