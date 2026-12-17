import type {
  FinishRequest,
  InitVideoRequest,
  PutChunkRequest,
  SourceLine,
  TranslatedCue,
} from '@yt/shared';

export class BadRequest extends Error {}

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
  need(/^\d+$/.test(raw) && Number.isSafeInteger(n), 'chunk_index không hợp lệ');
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
