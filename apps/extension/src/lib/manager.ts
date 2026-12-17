import type { RunResult, TranslateJob, TranslateMode, Progress } from './translator';

export interface RunningState {
  videoId: string;
  title: string;
  done: number;
  total: number;
  startedAt: number;
}

export interface StateStore {
  get(): Promise<RunningState | null>;
  set(s: RunningState | null): Promise<void>;
}

export type TranslationEvent =
  | ({ type: 'translate:progress' } & Progress)
  | ({ type: 'translate:finished' } & RunResult);

export interface ManagerDeps {
  store: StateStore;
  run(job: TranslateJob, mode: TranslateMode, onProgress: (p: Progress) => void): Promise<RunResult>;
  keepAlive: { start(): void; stop(): void };
  emit(ev: TranslationEvent): void;
  /** Báo backend khi lượt dịch trước bị gián đoạn (service worker bị tắt). */
  abandon?(videoId: string, error: string): Promise<unknown>;
}

export type StartResult = { ok: true } | { ok: false; error: string };

/** Đảm bảo tối đa một lượt dịch tại một thời điểm. */
export class TranslationManager {
  private current: RunningState | null = null;
  private running: Promise<RunResult> | null = null;

  constructor(private readonly deps: ManagerDeps) {}

  get state(): RunningState | null {
    return this.current;
  }

  /** Gọi khi service worker khởi động: lượt dịch còn ghi trong storage là lượt đã chết. */
  async recover(): Promise<void> {
    const stale = await this.deps.store.get();
    if (!stale || this.current) return;
    await this.deps.store.set(null);
    const error = `Lượt dịch bị gián đoạn ở ${stale.done}/${stale.total} chunk. Bấm "Dịch" để dịch tiếp.`;
    await this.deps.abandon?.(stale.videoId, error).catch(() => {});
    this.deps.emit({ type: 'translate:finished', videoId: stale.videoId, status: 'partial', total: stale.total, error });
  }

  start(job: TranslateJob, mode: TranslateMode): StartResult {
    if (this.current) {
      return {
        ok: false,
        error: `Đang có lượt dịch khác (“${this.current.title}”${
          this.current.total ? `, ${this.current.done}/${this.current.total}` : ''
        }). Hãy chờ xong rồi thử lại.`,
      };
    }
    const state: RunningState = { videoId: job.videoId, title: job.title, done: 0, total: 0, startedAt: Date.now() };
    this.current = state;
    this.deps.keepAlive.start();
    void this.deps.store.set(state);
    this.running = this.deps
      .run(job, mode, (p) => {
        state.done = p.done;
        state.total = p.total;
        void this.deps.store.set(state);
        this.deps.emit({ type: 'translate:progress', ...p });
      })
      .catch((e: unknown): RunResult => ({
        videoId: job.videoId,
        status: 'partial',
        total: state.total,
        error: e instanceof Error ? e.message : String(e),
      }))
      .then(async (r) => {
        this.current = null;
        this.running = null;
        this.deps.keepAlive.stop();
        await this.deps.store.set(null);
        this.deps.emit({ type: 'translate:finished', ...r });
        return r;
      });
    return { ok: true };
  }

  /** Dùng cho test: chờ lượt dịch hiện tại kết thúc. */
  async idle(): Promise<RunResult | null> {
    return this.running ? this.running : null;
  }
}
