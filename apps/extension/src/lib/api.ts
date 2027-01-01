import type {
  DubbingDetail,
  DubbingStatusResponse,
  DubPartScript,
  FinishRequest,
  FinishResponse,
  InitDubbingRequest,
  InitVideoRequest,
  PutChunkRequest,
  PutChunkResponse,
  PutScriptRequest,
  PutSentencesRequest,
  VideoDetail,
  VideoSourceResponse,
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
    return (await (await this.send(method, path, body)).json()) as T;
  }

  /** Gửi request, ném `ApiError` khi không thành công. */
  private async send(method: string, path: string, body?: unknown): Promise<Response> {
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
    if (res.ok) return res;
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

  /** GET, trả null khi không tìm thấy (404). */
  private async find<T>(path: string): Promise<T | null> {
    try {
      return await this.req<T>('GET', path);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'not_found') return null;
      throw e;
    }
  }

  /** Trả null khi video chưa có trên backend (404). */
  getVideo(id: string) {
    return this.find<VideoDetail>(this.path(id));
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

  getSource(id: string) {
    return this.req<VideoSourceResponse>('GET', this.path(id, '/source'));
  }

  /** Trả null khi video chưa có lồng tiếng (404). */
  getDubbing(id: string) {
    return this.find<DubbingDetail>(this.path(id, '/dubbing'));
  }

  initDubbing(id: string, body: InitDubbingRequest) {
    return this.req<DubbingStatusResponse>('PUT', this.path(id, '/dubbing'), body);
  }

  deleteDubbing(id: string) {
    return this.req<{ deleted: boolean }>('DELETE', this.path(id, '/dubbing'));
  }

  stopDubbing(id: string, error: string) {
    return this.req<DubbingStatusResponse>('POST', this.path(id, '/dubbing/finish'), { error: error.slice(0, 2000) });
  }

  private part(id: string, index: number, suffix: string) {
    return this.path(id, `/dubbing/parts/${index}/${suffix}`);
  }

  putSentences(id: string, index: number, body: PutSentencesRequest) {
    return this.req<DubbingStatusResponse>('PUT', this.part(id, index, 'sentences'), body);
  }

  putScript(id: string, index: number, body: PutScriptRequest) {
    return this.req<DubbingStatusResponse>('PUT', this.part(id, index, 'script'), body);
  }

  getScript(id: string, index: number) {
    return this.req<DubPartScript>('GET', this.part(id, index, 'script'));
  }

  async getAudio(id: string, index: number): Promise<ArrayBuffer> {
    return (await this.send('GET', this.part(id, index, 'audio'))).arrayBuffer();
  }

  health() {
    return this.req<{ db: string }>('GET', '/api/health');
  }
}
