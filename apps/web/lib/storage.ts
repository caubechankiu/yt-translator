/** Nơi lưu file audio lồng tiếng. Chỉ dùng trong code phía server. */
export interface AudioStorage {
  put(path: string, data: Uint8Array): Promise<void>;
  /** `null` khi file không tồn tại. */
  get(path: string): Promise<Uint8Array<ArrayBuffer> | null>;
  remove(paths: string[]): Promise<void>;
  /** Xóa mọi file nằm dưới `prefix` (không có dấu `/` ở cuối). */
  removePrefix(prefix: string): Promise<void>;
}

export const AUDIO_TYPE = 'audio/webm';
const PAGE = 100;

export interface SupabaseStorageOptions {
  url: string;
  serviceRoleKey: string;
  bucket: string;
  fetch?: typeof fetch;
}

/** Supabase Storage qua REST API, bucket private. */
export class SupabaseStorage implements AudioStorage {
  private readonly base: string;
  private readonly headers: Record<string, string>;
  private readonly fetch: typeof fetch;

  constructor(private readonly o: SupabaseStorageOptions) {
    this.base = `${o.url.replace(/\/+$/, '')}/storage/v1/object`;
    // Key kiểu mới (sb_secret_...) không phải JWT nên chỉ gửi ở header apikey.
    this.headers = {
      apikey: o.serviceRoleKey,
      ...(o.serviceRoleKey.startsWith('eyJ') ? { authorization: `Bearer ${o.serviceRoleKey}` } : {}),
    };
    this.fetch = o.fetch ?? fetch;
  }

  private async fail(action: string, res: Response): Promise<never> {
    throw new Error(`Supabase Storage: ${action} lỗi ${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`);
  }

  async put(path: string, data: Uint8Array): Promise<void> {
    const res = await this.fetch(`${this.base}/${this.o.bucket}/${path}`, {
      method: 'POST',
      headers: { ...this.headers, 'content-type': AUDIO_TYPE, 'x-upsert': 'true' },
      body: data as Uint8Array<ArrayBuffer>,
    });
    if (!res.ok) await this.fail('lưu file', res);
  }

  async get(path: string): Promise<Uint8Array<ArrayBuffer> | null> {
    const res = await this.fetch(`${this.base}/authenticated/${this.o.bucket}/${path}`, {
      headers: this.headers,
      cache: 'no-store',
    });
    if (res.ok) return new Uint8Array(await res.arrayBuffer());
    // Storage trả 400 kèm statusCode "404" khi không có file.
    const body = (await res.clone().json().catch(() => null)) as { statusCode?: string } | null;
    if (res.status === 404 || body?.statusCode === '404') return null;
    return this.fail('tải file', res);
  }

  async remove(paths: string[]): Promise<void> {
    if (paths.length === 0) return;
    const res = await this.fetch(`${this.base}/${this.o.bucket}`, {
      method: 'DELETE',
      headers: { ...this.headers, 'content-type': 'application/json' },
      body: JSON.stringify({ prefixes: paths }),
    });
    if (!res.ok) await this.fail('xóa file', res);
  }

  async removePrefix(prefix: string): Promise<void> {
    await this.remove(await this.listFiles(prefix));
  }

  /** API chỉ liệt kê một cấp; mục có `id` là `null` là thư mục con. */
  private async listFiles(prefix: string): Promise<string[]> {
    const files: string[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const res = await this.fetch(`${this.base}/list/${this.o.bucket}`, {
        method: 'POST',
        headers: { ...this.headers, 'content-type': 'application/json' },
        body: JSON.stringify({ prefix, limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } }),
      });
      if (!res.ok) await this.fail('liệt kê file', res);
      const items = (await res.json()) as { name: string; id: string | null }[];
      for (const it of items) {
        const path = `${prefix}/${it.name}`;
        if (it.id === null) files.push(...(await this.listFiles(path)));
        else files.push(path);
      }
      if (items.length < PAGE) return files;
    }
  }
}

let current: AudioStorage | null = null;

export function getStorage(): AudioStorage {
  if (!current) {
    const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey, DUBBING_BUCKET: bucket = 'dubbing' } = process.env;
    if (!url || !serviceRoleKey) throw new Error('SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY chưa được cấu hình');
    current = new SupabaseStorage({ url, serviceRoleKey, bucket });
  }
  return current;
}

/** Dùng cho test: thay bằng bản giả. */
export function setStorage(s: AudioStorage | null): void {
  current = s;
}
