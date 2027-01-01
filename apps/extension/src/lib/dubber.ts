import {
  buildDubContext,
  buildMergePrompt,
  buildScriptPrompt,
  fallbackMerge,
  linesToWords,
  parseMerge,
  parseScript,
  planParts,
  type Cue,
  type DubContextEntry,
} from '@yt/shared';
import type { ApiClient } from './api';
import type { ChatResult } from './chat-types';
import { CHUNK_DELAY, MAX_ATTEMPTS, RETRY_DELAY } from './translator';
import type { TtsClient } from './tts';

export interface DubJob {
  videoId: string;
  title: string;
  /** Giọng dùng khi tạo mới; làm tiếp thì giữ giọng đã có của video. */
  voice: string;
}

/** Số phần đã có lời trên tổng số phần. */
export interface DubProgress {
  videoId: string;
  done: number;
  total: number;
}

export interface DubResult {
  videoId: string;
  total: number;
  error?: string;
}

export interface DubberDeps {
  api: Pick<
    ApiClient,
    'getSource' | 'getDubbing' | 'initDubbing' | 'stopDubbing' | 'putSentences' | 'getScript' | 'putScript'
  >;
  tts: Pick<TtsClient, 'health' | 'voices' | 'synthesize'>;
  chat(prompt: string): Promise<ChatResult>;
  sleep(ms: number): Promise<void>;
  random?(): number;
  onProgress?(p: DubProgress): void;
  log?(...args: unknown[]): void;
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Lỗi phải dừng cả lượt tạo; thông báo đã gồm bước và phần. */
class Stop extends Error {}

/** Kiểm tra service và giọng trước khi làm bất cứ việc gì khác. */
async function checkService(
  tts: DubberDeps['tts'],
  voice: string,
  hint = 'Hãy chọn lại giọng ở trang tùy chọn.',
): Promise<void> {
  await tts.health();
  if (!(await tts.voices()).includes(voice)) throw new Error(`Giọng “${voice}” không có trong service. ${hint}`);
}

/** Làm tiếp luôn giữ giọng cũ của video, nên chỉ chọn lại giọng là chưa đủ. */
const RESUME_VOICE_HINT =
  'Hãy chọn giọng khác ở trang tùy chọn, rồi bấm “Tạo lại bằng giọng …” trên YouTube. ' +
  'Nếu không có nút đó, hãy xóa lồng tiếng và tạo mới.';

/**
 * Tạo lời lồng tiếng: mỗi phần một lượt ghép câu và một lượt dịch, lưu ngay sau mỗi lượt.
 * Không ném lỗi: mọi lỗi được trả về trong `DubResult`.
 */
export async function runDubbing(job: DubJob, deps: DubberDeps): Promise<DubResult> {
  const { api, tts } = deps;
  const { videoId } = job;
  const rnd = deps.random ?? Math.random;
  const wait = (r: { min: number; max: number }) => deps.sleep(r.min + rnd() * (r.max - r.min));
  const log = deps.log ?? (() => {});
  let total = 0;
  let started = false;
  let chats = 0;

  /** Hỏi ChatGPT tối đa 3 lần. `null` khi mọi lần đều hỏng; ném `Stop` khi cần người dùng. */
  async function ask<T>(
    label: string,
    prompt: string,
    parse: (text: string) => { ok: true; value: T } | { ok: false; error: string },
  ): Promise<{ value: T | null; error: string }> {
    let error = '';
    if (chats > 0) await wait(CHUNK_DELAY);
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      if (attempt > 1) await wait(RETRY_DELAY);
      chats++;
      const res = await deps.chat(prompt);
      if (!res.ok) {
        if (res.code === 'needs_user') throw new Stop(`${label}: ${res.message}`);
        error = res.message;
      } else {
        const r = parse(res.text);
        if (r.ok) return { value: r.value, error: '' };
        error = `kết quả không hợp lệ (${r.error})`;
      }
      log(`${label} lần ${attempt}: ${error}`);
    }
    return { value: null, error };
  }

  async function save<T>(label: string, run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (e) {
      throw new Stop(`${label}: không lưu được lên backend: ${errMsg(e)}`);
    }
  }

  /** Service có thể bị tắt giữa chừng: lời vẫn được tạo và lưu tiếp, lỗi được báo ở cuối. */
  let wakeError = '';
  async function wake(): Promise<void> {
    try {
      await tts.synthesize(videoId);
      wakeError = '';
    } catch (e) {
      wakeError = errMsg(e);
      log('không đánh thức được service', wakeError);
    }
  }

  try {
    const existing = await api.getDubbing(videoId);
    const source = await api.getSource(videoId);
    const words = linesToWords(source.lines);
    const plans = planParts(words);
    total = plans.length;
    if (total === 0) throw new Stop('Lời gốc của video rỗng');
    const resumable = existing?.source_hash === source.source_hash && existing.total_parts === total;
    const voice = resumable ? existing.voice : job.voice;
    await checkService(tts, voice, resumable ? RESUME_VOICE_HINT : undefined);

    await api.initDubbing(videoId, { source_hash: source.source_hash, total_parts: total, voice });
    started = true;
    const saved = new Map((resumable ? existing.parts : []).map((p) => [p.part_index, p]));
    let done = [...saved.values()].filter((p) => p.has_script).length;
    deps.onProgress?.({ videoId, done, total });
    if ([...saved.values()].some((p) => p.has_script && !p.has_audio)) await wake();

    let from = 0;
    let context: DubContextEntry[] | null = [];
    for (const plan of plans) {
      const i = plan.index;
      const old = saved.get(i);
      if (old?.has_script) {
        from = old.word_to;
        context = null; // chỉ đọc lại từ backend nếu phần sau cần
        continue;
      }
      const name = `phần ${i + 1}/${total}`;

      let sentences: Cue[];
      if (old) {
        sentences = (await api.getScript(videoId, i)).sentences;
        from = old.word_to;
      } else {
        const label = `Ghép câu ${name}`;
        const start = from;
        const r = await ask(label, buildMergePrompt(job.title, words.slice(start, plan.word_to)), (text) => {
          const m = parseMerge(words, start, plan, text);
          if (m.stats) log(label, m.stats);
          return m.ok ? { ok: true, value: m.part } : m;
        });
        if (!r.value) log(`${label}: dùng cách tách dự phòng (${r.error})`);
        const part = r.value ?? fallbackMerge(words, start, plan);
        await save(label, () => api.putSentences(videoId, i, part));
        sentences = part.sentences;
        from = part.word_to;
      }

      if (!context) {
        const prev = await api.getScript(videoId, i - 1);
        context = buildDubContext(prev.sentences, prev.script ?? []);
      }
      const label = `Dịch lời ${name}`;
      const r = await ask(label, buildScriptPrompt(job.title, sentences, context), (text) => {
        const s = parseScript(sentences, text);
        return s.ok ? { ok: true, value: s.script } : s;
      });
      if (!r.value) throw new Stop(`${label}: thất bại sau ${MAX_ATTEMPTS} lần thử, lỗi cuối: ${r.error}`);
      const script = r.value;
      await save(label, () => api.putScript(videoId, i, { script }));
      context = buildDubContext(sentences, script);
      deps.onProgress?.({ videoId, done: ++done, total });
      await wake();
    }
    if (wakeError) throw new Stop(`Tạo giọng: ${wakeError}`);
    return { videoId, total };
  } catch (e) {
    const error = errMsg(e);
    // Chỉ ghi lỗi lên backend khi lượt này đã thật sự bắt đầu.
    if (started) await api.stopDubbing(videoId, error).catch((x: unknown) => log('không báo được backend', errMsg(x)));
    return { videoId, total, error };
  }
}

/** Tạo lại audio bằng giọng khác từ lời đã có, không dùng ChatGPT. */
export async function changeVoice(
  videoId: string,
  voice: string,
  deps: Pick<DubberDeps, 'api' | 'tts'>,
): Promise<void> {
  await checkService(deps.tts, voice);
  const d = await deps.api.getDubbing(videoId);
  if (!d) throw new Error('Video chưa có lồng tiếng');
  await deps.api.initDubbing(videoId, { source_hash: d.source_hash, total_parts: d.total_parts, voice });
  await deps.tts.synthesize(videoId);
}
