import {
  buildContext,
  buildPrompt,
  parseAndValidate,
  splitChunks,
  toCue,
  type ContextEntry,
  type Cue,
  type SourceKind,
  type SourceLine,
  type VideoStatus,
} from '@yt/shared';
import type { ApiClient } from './api';
import type { ChatResult } from './chat-types';

export interface TranslateJob {
  videoId: string;
  title: string;
  channel: string | null;
  kind: SourceKind;
  lang: string;
  sourceHash: string;
  lines: SourceLine[];
}

/** `translate`: dịch mới hoặc dịch tiếp; `retranslate`: xóa bản cũ rồi dịch lại từ đầu. */
export type TranslateMode = 'translate' | 'retranslate';

export interface Progress {
  videoId: string;
  done: number;
  total: number;
  /** Chunk vừa lưu và cues của nó (để overlay cập nhật ngay). */
  chunkIndex?: number;
  cues?: Cue[];
}

export interface RunResult {
  videoId: string;
  status: VideoStatus;
  total: number;
  error?: string;
}

export interface TranslatorDeps {
  api: Pick<ApiClient, 'getVideo' | 'initVideo' | 'deleteChunks' | 'putChunk' | 'finish'>;
  chat(prompt: string): Promise<ChatResult>;
  sleep(ms: number): Promise<void>;
  random?(): number;
  onProgress?(p: Progress): void;
  log?(...args: unknown[]): void;
}

export const MAX_ATTEMPTS = 3;
/** Nghỉ giữa các lần thử: 5–15 giây. */
export const RETRY_DELAY = { min: 5_000, max: 15_000 };
/** Nghỉ giữa hai chunk thành công: 2–6 giây. */
export const CHUNK_DELAY = { min: 2_000, max: 6_000 };

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Điều phối một lượt dịch (design mục 6). Không ném lỗi: mọi lỗi được trả về trong `RunResult`. */
export async function runTranslation(job: TranslateJob, mode: TranslateMode, deps: TranslatorDeps): Promise<RunResult> {
  const { api, videoId } = { api: deps.api, videoId: job.videoId };
  const rnd = deps.random ?? Math.random;
  const wait = (r: { min: number; max: number }) => deps.sleep(r.min + rnd() * (r.max - r.min));
  const log = deps.log ?? (() => {});

  const chunks = splitChunks(job.lines);
  const total = chunks.length;
  if (total === 0) return { videoId, status: 'partial', total: 0, error: 'Không lấy được phụ đề (danh sách dòng rỗng)' };

  const contexts = new Map<number, ContextEntry[]>();
  const saved = new Set<number>();
  const init = () =>
    api.initVideo(videoId, {
      title: job.title,
      channel: job.channel,
      source_kind: job.kind,
      source_hash: job.sourceHash,
      total_chunks: total,
    });

  try {
    if (mode === 'retranslate') {
      await api.deleteChunks(videoId);
      await init();
    } else {
      const existing = await api.getVideo(videoId);
      const sameSource =
        existing !== null && existing.source_hash === job.sourceHash && existing.total_chunks === total;
      if (existing && !sameSource) {
        log('nguồn đã đổi -> dịch lại từ đầu');
        await api.deleteChunks(videoId);
      } else if (existing) {
        for (const i of existing.chunk_indexes) saved.add(i);
        for (const [k, ctx] of Object.entries(existing.contexts)) contexts.set(Number(k), ctx);
      }
      await init();
    }
  } catch (e) {
    return { videoId, status: 'partial', total, error: errMsg(e) };
  }

  const todo = chunks.filter((c) => !saved.has(c.index));
  deps.onProgress?.({ videoId, done: saved.size, total });

  const fail = async (error: string): Promise<RunResult> => {
    try {
      const r = await api.finish(videoId, { ok: false, error });
      return { videoId, status: r.status, total, error };
    } catch (e) {
      return { videoId, status: 'partial', total, error: `${error} (không báo được backend: ${errMsg(e)})` };
    }
  };

  for (let t = 0; t < todo.length; t++) {
    const chunk = todo[t]!;
    const label = `Chunk ${chunk.index + 1}/${total}`;
    const prompt = buildPrompt({
      title: job.title,
      kind: job.kind,
      lines: chunk.lines,
      context: chunk.index > 0 ? contexts.get(chunk.index - 1) : undefined,
    });

    let lastError = '';
    let cues = null;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      if (attempt > 1) await wait(RETRY_DELAY);
      const res = await deps.chat(prompt);
      if (!res.ok) {
        lastError = res.message;
        log(`${label} lần ${attempt}: ${res.code} ${res.message}`);
        if (res.code === 'needs_user') return fail(`${label}: ${res.message}`);
        continue;
      }
      const v = parseAndValidate(job.kind, chunk.lines, res.text);
      if (!v.ok) {
        lastError = `kết quả không hợp lệ (${v.error})`;
        log(`${label} lần ${attempt}: ${lastError}`);
        continue;
      }
      cues = v.cues;
      break;
    }
    if (!cues) return fail(`${label}: thất bại sau ${MAX_ATTEMPTS} lần thử, lỗi cuối: ${lastError}`);

    try {
      await api.putChunk(videoId, chunk.index, {
        src_from: chunk.from,
        src_to: chunk.to,
        source_lines: chunk.lines,
        cues,
      });
    } catch (e) {
      return fail(`${label}: không lưu được lên backend: ${errMsg(e)}`);
    }
    saved.add(chunk.index);
    contexts.set(chunk.index, buildContext(chunk.lines, cues));
    deps.onProgress?.({ videoId, done: saved.size, total, chunkIndex: chunk.index, cues: cues.map(toCue) });
    if (t < todo.length - 1) await wait(CHUNK_DELAY);
  }

  try {
    const r = await api.finish(videoId, { ok: true });
    return { videoId, status: r.status, total };
  } catch (e) {
    return { videoId, status: 'partial', total, error: `Không báo kết thúc được cho backend: ${errMsg(e)}` };
  }
}
