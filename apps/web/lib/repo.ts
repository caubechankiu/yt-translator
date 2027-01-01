import {
  buildContext,
  sortCues,
  toCue,
  type ContextEntry,
  type Cue,
  type FinishRequest,
  type InitVideoRequest,
  type PutChunkRequest,
  type SourceKind,
  type SourceLine,
  type TranslatedCue,
  type VideoDetail,
  type VideoStatus,
  type VideoSummary,
} from '@yt/shared';
import type { TransactionSql } from 'postgres';
import type { Sql } from './db';

export class NotFound extends Error {}
export class OutOfRange extends Error {}

interface VideoRow {
  video_id: string;
  title: string;
  channel: string | null;
  source_kind: SourceKind;
  source_hash: string;
  total_chunks: number;
  status: VideoStatus;
  last_error: string | null;
  updated_at: Date;
}

const iso = (d: Date) => new Date(d).toISOString();

async function countChunks(sql: Sql | TransactionSql, id: string, total: number): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from yt_translator.chunks
    where video_id = ${id} and chunk_index < ${total}`;
  return row?.count ?? 0;
}

/** Tạo hoặc cập nhật metadata video, đặt `translating`. Chunk đã lưu được giữ nguyên. */
export async function initVideo(sql: Sql, id: string, r: InitVideoRequest): Promise<VideoStatus> {
  await sql`
    insert into yt_translator.videos
      (video_id, title, channel, source_kind, source_hash, total_chunks, status, last_error)
    values (${id}, ${r.title}, ${r.channel}, ${r.source_kind}, ${r.source_hash}, ${r.total_chunks}, 'translating', null)
    on conflict (video_id) do update set
      title = excluded.title,
      channel = excluded.channel,
      source_kind = excluded.source_kind,
      source_hash = excluded.source_hash,
      total_chunks = excluded.total_chunks,
      status = 'translating',
      last_error = null,
      updated_at = now()`;
  return 'translating';
}

/** Xóa toàn bộ chunk và lồng tiếng của video. File audio do nơi gọi dọn khi `had_dubbing`. */
export async function deleteChunks(sql: Sql, id: string): Promise<{ deleted: number; had_dubbing: boolean }> {
  return sql.begin(async (tx) => {
    // Khóa dòng video trước để không có lượt khởi tạo lồng tiếng nào chen vào giữa.
    await tx`update yt_translator.videos set updated_at = now() where video_id = ${id}`;
    const dub = await tx`delete from yt_translator.dubbings where video_id = ${id}`;
    const res = await tx`delete from yt_translator.chunks where video_id = ${id}`;
    return { deleted: res.count, had_dubbing: dub.count > 0 };
  });
}

/** Lưu (ghi đè) một chunk; tự đặt `done` khi đã đủ chunk. */
export async function putChunk(
  sql: Sql,
  id: string,
  index: number,
  r: PutChunkRequest,
): Promise<{ status: VideoStatus; chunk_count: number }> {
  return sql.begin(async (tx) => {
    const [v] = await tx<{ total_chunks: number; status: VideoStatus }[]>`
      select total_chunks, status from yt_translator.videos where video_id = ${id} for update`;
    if (!v) throw new NotFound();
    if (index < 0 || index >= v.total_chunks) throw new OutOfRange();
    await tx`
      insert into yt_translator.chunks (video_id, chunk_index, src_from, src_to, source_lines, cues)
      values (${id}, ${index}, ${r.src_from}, ${r.src_to}, ${tx.json(r.source_lines as never)}, ${tx.json(r.cues as never)})
      on conflict (video_id, chunk_index) do update set
        src_from = excluded.src_from,
        src_to = excluded.src_to,
        source_lines = excluded.source_lines,
        cues = excluded.cues,
        translated_at = now()`;
    const count = await countChunks(tx, id, v.total_chunks);
    const status: VideoStatus = count >= v.total_chunks ? 'done' : v.status;
    await tx`
      update yt_translator.videos
      set status = ${status}, last_error = case when ${status} = 'done' then null else last_error end, updated_at = now()
      where video_id = ${id}`;
    return { status, chunk_count: count };
  });
}

/** Kết thúc lượt dịch: đủ chunk thì `done`, chưa đủ thì `partial` (kèm `last_error`). */
export async function finishVideo(sql: Sql, id: string, r: FinishRequest): Promise<VideoStatus> {
  return sql.begin(async (tx) => {
    const [v] = await tx<{ total_chunks: number }[]>`
      select total_chunks from yt_translator.videos where video_id = ${id} for update`;
    if (!v) throw new NotFound();
    const count = await countChunks(tx, id, v.total_chunks);
    const status: VideoStatus = count >= v.total_chunks ? 'done' : 'partial';
    const lastError = r.ok ? null : (r.error ?? 'Lỗi không rõ');
    await tx`
      update yt_translator.videos
      set status = ${status}, last_error = ${status === 'done' ? null : lastError}, updated_at = now()
      where video_id = ${id}`;
    return status;
  });
}

const summary = (v: VideoRow): VideoSummary => ({
  video_id: v.video_id,
  title: v.title,
  channel: v.channel,
  status: v.status,
  updated_at: iso(v.updated_at),
});

/** Các video có ít nhất một chunk, mới cập nhật đứng đầu. */
export async function listVideos(sql: Sql): Promise<VideoSummary[]> {
  const rows = await sql<VideoRow[]>`
    select v.* from yt_translator.videos v
    where exists (select 1 from yt_translator.chunks c where c.video_id = v.video_id)
    order by v.updated_at desc, v.video_id`;
  return rows.map(summary);
}

/** Thông tin video + cues gộp + ngữ cảnh cuối mỗi chunk. */
export async function getVideo(sql: Sql, id: string): Promise<VideoDetail> {
  const [v] = await sql<VideoRow[]>`select * from yt_translator.videos where video_id = ${id}`;
  if (!v) throw new NotFound();
  const chunks = await sql<{ chunk_index: number; source_lines: SourceLine[]; cues: TranslatedCue[] }[]>`
    select chunk_index, source_lines, cues from yt_translator.chunks
    where video_id = ${id} order by chunk_index`;
  const cues: Cue[] = [];
  const contexts: Record<string, ContextEntry[]> = {};
  for (const c of chunks) {
    const sorted = sortCues(c.cues);
    cues.push(...sorted.map(toCue));
    contexts[String(c.chunk_index)] = buildContext(c.source_lines, sorted);
  }
  return {
    ...summary(v),
    source_kind: v.source_kind,
    source_hash: v.source_hash,
    total_chunks: v.total_chunks,
    last_error: v.last_error,
    chunk_indexes: chunks.map((c) => c.chunk_index),
    cues,
    contexts,
  };
}
