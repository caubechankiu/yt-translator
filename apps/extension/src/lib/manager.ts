import type { DubJob, DubProgress, DubResult } from './dubber';
import type { Progress, RunResult, TranslateJob, TranslateMode } from './translator';

export interface RunningState {
  /** Loại lượt chạy; không có nghĩa là dịch phụ đề. */
  kind?: 'translate' | 'dubbing';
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
  | ({ type: 'translate:finished' } & RunResult)
  | ({ type: 'dubbing:progress' } & DubProgress)
  | ({ type: 'dubbing:finished' } & DubResult);

export interface ManagerDeps {
  store: StateStore;
  run(job: TranslateJob, mode: TranslateMode, onProgress: (p: Progress) => void): Promise<RunResult>;
  runDubbing(job: DubJob, onProgress: (p: DubProgress) => void): Promise<DubResult>;
  keepAlive: { start(): void; stop(): void };
  emit(ev: TranslationEvent): void;
  /** Báo backend khi lượt trước bị gián đoạn (service worker bị tắt). */
  abandon?(videoId: string, error: string, kind: 'translate' | 'dubbing'): Promise<unknown>;
}

export type StartResult = { ok: true } | { ok: false; error: string };

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Đảm bảo tối đa một lượt dùng ChatGPT tại một thời điểm, chung cho dịch phụ đề và tạo lời lồng tiếng. */
export class TranslationManager {
  private current: RunningState | null = null;
  private running: Promise<RunResult | DubResult> | null = null;

  constructor(private readonly deps: ManagerDeps) {}

  get state(): RunningState | null {
    return this.current;
  }

  /** Gọi khi service worker khởi động: lượt còn ghi trong storage là lượt đã chết. */
  async recover(): Promise<void> {
    const stale = await this.deps.store.get();
    if (!stale || this.current) return;
    await this.deps.store.set(null);
    const { videoId, done, total, kind = 'translate' } = stale;
    const error =
      kind === 'dubbing'
        ? `Lượt tạo lời lồng tiếng bị gián đoạn ở ${done}/${total} phần. Bấm "Làm tiếp lồng tiếng".`
        : `Lượt dịch bị gián đoạn ở ${done}/${total} chunk. Bấm "Dịch" để dịch tiếp.`;
    await this.deps.abandon?.(videoId, error, kind).catch(() => {});
    if (kind === 'dubbing') this.deps.emit({ type: 'dubbing:finished', videoId, total, error });
    else this.deps.emit({ type: 'translate:finished', videoId, status: 'partial', total, error });
  }

  start(job: TranslateJob, mode: TranslateMode): StartResult {
    return this.launch('translate', job, async (state) => {
      const r = await this.deps
        .run(job, mode, (p) => {
          this.progress(state, p);
          this.deps.emit({ type: 'translate:progress', ...p });
        })
        .catch((e: unknown): RunResult => ({ videoId: job.videoId, status: 'partial', total: state.total, error: errMsg(e) }));
      return { result: r, event: { type: 'translate:finished', ...r } };
    });
  }

  startDubbing(job: DubJob): StartResult {
    return this.launch('dubbing', job, async (state) => {
      const r = await this.deps
        .runDubbing(job, (p) => {
          this.progress(state, p);
          this.deps.emit({ type: 'dubbing:progress', ...p });
        })
        .catch((e: unknown): DubResult => ({ videoId: job.videoId, total: state.total, error: errMsg(e) }));
      return { result: r, event: { type: 'dubbing:finished', ...r } };
    });
  }

  private progress(state: RunningState, p: { done: number; total: number }): void {
    state.done = p.done;
    state.total = p.total;
    void this.deps.store.set(state);
  }

  private launch(
    kind: 'translate' | 'dubbing',
    job: { videoId: string; title: string },
    exec: (state: RunningState) => Promise<{ result: RunResult | DubResult; event: TranslationEvent }>,
  ): StartResult {
    if (this.current) {
      const c = this.current;
      const what = c.kind === 'dubbing' ? 'Đang có lượt tạo lời lồng tiếng' : 'Đang có lượt dịch khác';
      return {
        ok: false,
        error: `${what} (“${c.title}”${c.total ? `, ${c.done}/${c.total}` : ''}). Hãy chờ xong rồi thử lại.`,
      };
    }
    const state: RunningState = { kind, videoId: job.videoId, title: job.title, done: 0, total: 0, startedAt: Date.now() };
    this.current = state;
    this.deps.keepAlive.start();
    void this.deps.store.set(state);
    this.running = exec(state).then(async ({ result, event }) => {
      this.current = null;
      this.running = null;
      this.deps.keepAlive.stop();
      await this.deps.store.set(null);
      this.deps.emit(event);
      return result;
    });
    return { ok: true };
  }

  /** Dùng cho test: chờ lượt hiện tại kết thúc. */
  async idle(): Promise<RunResult | DubResult | null> {
    return this.running ? this.running : null;
  }
}
