import type {
  FinishRequest,
  FinishResponse,
  InitVideoRequest,
  PutChunkRequest,
  PutChunkResponse,
  VideoDetail,
} from '@yt/shared';

export type ApiErrorCode = 'not_configured' | 'unauthorized' | 'not_found' | 'bad_request' | 'server' | 'network';

export class ApiError extends Error {
  constructor(
    public readonly code: ApiErrorCode,
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiClientOptions {
  backendUrl: string;
  apiKey: string;
  fetch?: typeof fetch;
}

/** Client gọi backend, luôn gửi header `x-api-key`. */
export class ApiClient {
  private readonly base: string;
  private readonly key: string;
  private readonly f: typeof fetch;

  constructor(opts: ApiClientOptions) {
    this.base = opts.backendUrl.replace(/\/+$/, '');
    this.key = opts.apiKey;
    this.f = opts.fetch ?? ((...a) => fetch(...a));
  }

  private async req<T>(method: string, path: string, body?: unknown): Promise<T> {
    if (!this.base || !this.key) {
      throw new ApiError('not_configured', 'Chưa cấu hình URL backend hoặc API key (mở trang tùy chọn của extension)');
    }
    let res: Response;
    try {
      res = await this.f(`${this.base}${path}`, {
        method,
        headers: {
          'x-api-key': this.key,
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      throw new ApiError('network', `Không kết nối được backend: ${(e as Error).message}`);
    }
    if (res.ok) return (await res.json()) as T;
    let detail = '';
    try {
      detail = ((await res.json()) as { error?: string }).error ?? '';
    } catch {
      /* body không phải JSON */
    }
    switch (res.status) {
      case 401:
        throw new ApiError('unauthorized', 'API key không đúng (401). Kiểm tra trang tùy chọn của extension.', 401);
      case 404:
        throw new ApiError('not_found', 'Không tìm thấy (404)', 404);
      case 400:
        throw new ApiError('bad_request', `Dữ liệu không hợp lệ (400)${detail ? `: ${detail}` : ''}`, 400);
      default:
        throw new ApiError('server', `Lỗi backend (${res.status})${detail ? `: ${detail}` : ''}`, res.status);
    }
  }

  private path(id: string, suffix = '') {
    return `/api/videos/${encodeURIComponent(id)}${suffix}`;
  }

  /** Trả null khi video chưa có trên backend (404). */
  async getVideo(id: string): Promise<VideoDetail | null> {
    try {
      return await this.req<VideoDetail>('GET', this.path(id));
    } catch (e) {
      if (e instanceof ApiError && e.code === 'not_found') return null;
      throw e;
    }
  }

  initVideo(id: string, body: InitVideoRequest) {
    return this.req<{ status: string }>('PUT', this.path(id), body);
  }

  deleteChunks(id: string) {
    return this.req<{ deleted: number }>('DELETE', this.path(id, '/chunks'));
  }

  putChunk(id: string, index: number, body: PutChunkRequest) {
    return this.req<PutChunkResponse>('PUT', this.path(id, `/chunks/${index}`), body);
  }

  finish(id: string, body: FinishRequest) {
    return this.req<FinishResponse>('POST', this.path(id, '/finish'), body);
  }

  health() {
    return this.req<{ db: string }>('GET', '/api/health');
  }
}
