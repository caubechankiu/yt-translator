import type {
  Cue,
  FinishRequest,
  InitDubbingRequest,
  InitVideoRequest,
  PutChunkRequest,
  PutScriptRequest,
  PutSentencesRequest,
  SourceLine,
  TranslatedCue,
} from '@yt/shared';

export class BadRequest extends Error {}
/** Dữ liệu vượt dung lượng cho phép (HTTP 413). */
export class TooLarge extends Error {}

export const MAX_AUDIO_BYTES = 4 * 1024 * 1024;

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min = 0): v is number => Number.isInteger(v) && (v as number) >= min;
const isStr = (v: unknown, max = 10_000): v is string => typeof v === 'string' && v.length <= max;

function need(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new BadRequest(msg);
}

export function parseVideoId(id: string): string {
  need(VIDEO_ID_RE.test(id), 'video_id không hợp lệ');
  return id;
}

export function parseChunkIndex(raw: string): number {
  const n = Number(raw);
  need(/^\d+$/.test(raw) && Number.isSafeInteger(n), 'chỉ số không hợp lệ');
  return n;
}

export function parseInitVideo(body: unknown): InitVideoRequest {
  need(isObj(body), 'body phải là object');
  const { title, channel, source_kind, source_hash, total_chunks } = body;
  need(isStr(title, 1000) && title.trim(), 'title không hợp lệ');
  need(channel === null || channel === undefined || isStr(channel, 1000), 'channel không hợp lệ');
  need(source_kind === 'manual' || source_kind === 'asr', 'source_kind không hợp lệ');
  need(isStr(source_hash, 200) && source_hash, 'source_hash không hợp lệ');
  need(isInt(total_chunks, 1) && total_chunks <= 10_000, 'total_chunks không hợp lệ');
  return { title, channel: (channel as string | null | undefined) ?? null, source_kind, source_hash, total_chunks };
}

function isSourceLine(v: unknown): v is SourceLine {
  return isObj(v) && isInt(v.n, 1) && isInt(v.start_ms) && isInt(v.end_ms) && isStr(v.text);
}
function isCue(v: unknown): v is TranslatedCue {
  return (
    isObj(v) && isInt(v.from, 1) && isInt(v.to, 1) && isInt(v.start_ms) && isInt(v.end_ms) && isStr(v.text)
  );
}

export function parsePutChunk(body: unknown): PutChunkRequest {
  need(isObj(body), 'body phải là object');
  const { src_from, src_to, source_lines, cues } = body;
  need(isInt(src_from, 1) && isInt(src_to, 1) && src_from <= src_to, 'src_from/src_to không hợp lệ');
  need(Array.isArray(source_lines) && source_lines.every(isSourceLine), 'source_lines không hợp lệ');
  need(Array.isArray(cues) && cues.length > 0 && cues.every(isCue), 'cues không hợp lệ');
  return { src_from, src_to, source_lines, cues };
}

export function parseFinish(body: unknown): FinishRequest {
  need(isObj(body), 'body phải là object');
  const { ok, error } = body;
  need(typeof ok === 'boolean', 'ok phải là boolean');
  need(error === undefined || error === null || isStr(error, 5000), 'error không hợp lệ');
  return { ok, error: (error as string | null | undefined) ?? undefined };
}

/** Câu lồng tiếng: chỉ giữ `{start_ms, end_ms, text}`, chữ không rỗng. */
function parseCues(v: unknown, name: string): Cue[] {
  need(Array.isArray(v) && v.length > 0 && v.length <= 5000, `${name} không hợp lệ`);
  return v.map((c: unknown) => {
    need(
      isObj(c) && isInt(c.start_ms) && isInt(c.end_ms, c.start_ms) && isStr(c.text) && c.text.trim(),
      `${name} không hợp lệ`,
    );
    return { start_ms: c.start_ms, end_ms: c.end_ms, text: c.text };
  });
}

export function parseInitDubbing(body: unknown): InitDubbingRequest {
  need(isObj(body), 'body phải là object');
  const { source_hash, total_parts, voice } = body;
  need(isStr(source_hash, 200) && source_hash, 'source_hash không hợp lệ');
  need(isInt(total_parts, 1) && total_parts <= 10_000, 'total_parts không hợp lệ');
  need(isStr(voice, 100) && voice.trim(), 'voice không hợp lệ');
  return { source_hash, total_parts, voice };
}

export function parseStopDubbing(body: unknown): { error: string } {
  need(isObj(body) && isStr(body.error, 5000) && body.error.trim(), 'error không hợp lệ');
  return { error: body.error };
}

export function parsePutSentences(body: unknown): PutSentencesRequest {
  need(isObj(body), 'body phải là object');
  const { word_from, word_to, start_ms, end_ms } = body;
  need(isInt(word_from) && isInt(word_to, word_from + 1), 'word_from/word_to không hợp lệ');
  need(isInt(start_ms) && isInt(end_ms, start_ms + 1), 'start_ms/end_ms không hợp lệ');
  return { word_from, word_to, start_ms, end_ms, sentences: parseCues(body.sentences, 'sentences') };
}

export function parsePutScript(body: unknown): PutScriptRequest {
  need(isObj(body), 'body phải là object');
  return { script: parseCues(body.script, 'script') };
}

const UUID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Form gồm `script_rev`, `cues` (JSON) và `audio` (file WebM). */
export async function parsePutAudio(req: Request): Promise<{ script_rev: string; cues: Cue[]; audio: Uint8Array }> {
  // Chặn sớm trước khi đọc body; cues và phần bao của form được chừa 256 KB.
  if (Number(req.headers.get('content-length') ?? 0) > MAX_AUDIO_BYTES + 256 * 1024) throw new TooLarge('Audio lớn hơn 4 MB');
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new BadRequest('body phải là multipart/form-data');
  }
  const [rev, cues, audio] = ['script_rev', 'cues', 'audio'].map((k) => form.get(k));
  need(typeof rev === 'string' && UUID_RE.test(rev), 'script_rev không hợp lệ');
  need(audio instanceof Blob && audio.size > 0, 'audio không hợp lệ');
  if (audio.size > MAX_AUDIO_BYTES) throw new TooLarge('Audio lớn hơn 4 MB');
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(cues));
  } catch {
    throw new BadRequest('cues không hợp lệ');
  }
  return { script_rev: rev, cues: parseCues(parsed, 'cues'), audio: new Uint8Array(await audio.arrayBuffer()) };
}
