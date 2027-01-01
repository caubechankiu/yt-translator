import { randomUUID } from 'node:crypto';
import type {
  Cue,
  DubbingDetail,
  DubbingStatus,
  DubPartScript,
  InitDubbingRequest,
  PutSentencesRequest,
  SourceLine,
  VideoSourceResponse,
  VideoStatus,
} from '@yt/shared';
import type { TransactionSql } from 'postgres';
import type { Sql } from './db';
import { NotFound, OutOfRange } from './repo';
import type { AudioStorage } from './storage';

/** Trạng thái hiện tại không cho phép thao tác (HTTP 409). */
export class Conflict extends Error {}

interface DubbingRow {
  video_id: string;
  source_hash: string;
  total_parts: number;
  voice: string;
  status: DubbingStatus;
  last_error: string | null;
}

interface PartRow {
  part_index: number;
  word_from: number;
  word_to: number;
  start_ms: number;
  end_ms: number;
  sentences: Cue[];
  script: Cue[] | null;
  script_rev: string | null;
  cues: Cue[] | null;
  audio_path: string | null;
}

/** DB đã đúng trước khi dọn file, nên lỗi ở bước này chỉ để lại file mồ côi cho lần xóa sau. */
async function cleanup(run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (e) {
    console.error('Không dọn được file audio', e);
  }
}

/** Xóa mọi file audio của một video. */
export const purgeAudio = (storage: () => AudioStorage, id: string) => cleanup(() => storage().removePrefix(id));

async function lockDubbing(tx: TransactionSql, id: string, index?: number): Promise<DubbingRow> {
  const [d] = await tx<DubbingRow[]>`select * from yt_translator.dubbings where video_id = ${id} for update`;
  if (!d) throw new NotFound();
  if (index !== undefined && index >= d.total_parts) throw new OutOfRange();
  return d;
}

/** Đủ audio thì `done`; chưa đủ thì `done` cũ thành `processing`, còn lại giữ nguyên. */
async function refreshStatus(tx: TransactionSql, d: DubbingRow): Promise<DubbingStatus> {
  const [row] = await tx<{ count: number }[]>`
    select count(*)::int as count from yt_translator.dubbing_parts
    where video_id = ${d.video_id} and part_index < ${d.total_parts} and audio_path is not null`;
  const status: DubbingStatus = row!.count >= d.total_parts ? 'done' : d.status === 'done' ? 'processing' : d.status;
  await tx`
    update yt_translator.dubbings
    set status = ${status}, last_error = case when ${status} = 'partial' then last_error end, updated_at = now()
    where video_id = ${d.video_id}`;
  return status;
}

/** Mọi dòng tiếng Anh đã lưu của một video `done`. */
export async function getSource(sql: Sql, id: string): Promise<VideoSourceResponse> {
  const [v] = await sql<{ title: string; status: VideoStatus; source_hash: string; total_chunks: number }[]>`
    select title, status, source_hash, total_chunks from yt_translator.videos where video_id = ${id}`;
  if (!v) throw new NotFound();
  if (v.status !== 'done') throw new Conflict('Video chưa dịch xong phụ đề');
  const chunks = await sql<{ source_lines: SourceLine[] }[]>`
    select source_lines from yt_translator.chunks
    where video_id = ${id} and chunk_index < ${v.total_chunks} order by chunk_index`;
  const byN = new Map(chunks.flatMap((c) => c.source_lines).map((l) => [l.n, l]));
  const lines = [...byN.values()].sort((a, b) => a.start_ms - b.start_ms || a.n - b.n);
  return { title: v.title, source_hash: v.source_hash, lines };
}

/** Khởi tạo, làm tiếp, đổi giọng (giữ lời, bỏ audio) hoặc làm lại từ đầu khi nguồn đã đổi. */
export async function initDubbing(
  sql: Sql,
  storage: () => AudioStorage,
  id: string,
  r: InitDubbingRequest,
): Promise<DubbingStatus> {
  const { status, stale } = await sql.begin(async (tx) => {
    const [v] = await tx<{ status: VideoStatus; source_hash: string }[]>`
      select status, source_hash from yt_translator.videos where video_id = ${id} for update`;
    if (!v) throw new NotFound();
    if (v.status !== 'done') throw new Conflict('Video chưa dịch xong phụ đề');
    if (v.source_hash !== r.source_hash) throw new Conflict('Lời gốc của video đã thay đổi');

    const [old] = await tx<DubbingRow[]>`select * from yt_translator.dubbings where video_id = ${id} for update`;
    const sameSource = old?.source_hash === r.source_hash && old.total_parts === r.total_parts;
    const stale: string[] = [];
    if (old && (!sameSource || old.voice !== r.voice)) {
      const files = await tx<{ audio_path: string }[]>`
        select audio_path from yt_translator.dubbing_parts where video_id = ${id} and audio_path is not null`;
      stale.push(...files.map((f) => f.audio_path));
      if (!sameSource) await tx`delete from yt_translator.dubbings where video_id = ${id}`;
      else {
        await tx`
          update yt_translator.dubbing_parts
          set script_rev = case when script is null then null else gen_random_uuid() end,
              cues = null, audio_path = null, audio_bytes = null, updated_at = now()
          where video_id = ${id}`;
      }
    }
    const [d] = await tx<DubbingRow[]>`
      insert into yt_translator.dubbings (video_id, source_hash, total_parts, voice, status)
      values (${id}, ${r.source_hash}, ${r.total_parts}, ${r.voice}, 'processing')
      on conflict (video_id) do update set voice = excluded.voice, status = 'processing', last_error = null
      returning *`;
    return { status: await refreshStatus(tx, d!), stale };
  });
  if (stale.length > 0) await cleanup(() => storage().remove(stale));
  return status;
}

export async function getDubbing(sql: Sql, id: string): Promise<DubbingDetail> {
  const [d] = await sql<DubbingRow[]>`select * from yt_translator.dubbings where video_id = ${id}`;
  if (!d) throw new NotFound();
  const parts = await sql<(Omit<PartRow, 'sentences' | 'script'> & { has_script: boolean })[]>`
    select part_index, word_from, word_to, start_ms, end_ms, script is not null as has_script, script_rev, cues, audio_path
    from yt_translator.dubbing_parts where video_id = ${id} order by part_index`;
  return {
    video_id: id,
    source_hash: d.source_hash,
    total_parts: d.total_parts,
    voice: d.voice,
    status: d.status,
    last_error: d.last_error,
    parts: parts.map(({ audio_path, cues, ...p }) => ({ ...p, has_audio: audio_path !== null, cues: cues ?? [] })),
  };
}

/** Xóa lồng tiếng, không đụng tới phụ đề. Trả về `false` nếu không có gì để xóa. */
export async function deleteDubbing(sql: Sql, storage: () => AudioStorage, id: string): Promise<boolean> {
  const res = await sql`delete from yt_translator.dubbings where video_id = ${id}`;
  // Luôn dọn, kể cả khi DB đã trống, để xóa file mồ côi của lần trước.
  await purgeAudio(storage, id);
  return res.count > 0;
}

/** Lượt tạo dừng vì lỗi: `partial` kèm lý do, trừ khi đã đủ audio. */
export async function stopDubbing(sql: Sql, id: string, error: string): Promise<DubbingStatus> {
  return sql.begin(async (tx) => {
    const d = await lockDubbing(tx, id);
    if (d.status === 'done') return d.status;
    await tx`
      update yt_translator.dubbings set status = 'partial', last_error = ${error}, updated_at = now()
      where video_id = ${id}`;
    return 'partial' as const;
  });
}

const findPart = async (sql: Sql | TransactionSql, id: string, index: number): Promise<PartRow | undefined> =>
  (await sql<PartRow[]>`select * from yt_translator.dubbing_parts where video_id = ${id} and part_index = ${index}`)[0];

/** Lưu kết quả ghép câu; xóa lời và audio cũ của phần. */
export async function putSentences(
  sql: Sql,
  storage: () => AudioStorage,
  id: string,
  index: number,
  r: PutSentencesRequest,
): Promise<DubbingStatus> {
  const { status, old } = await sql.begin(async (tx) => {
    const d = await lockDubbing(tx, id, index);
    const old = (await findPart(tx, id, index))?.audio_path;
    await tx`
      insert into yt_translator.dubbing_parts (video_id, part_index, word_from, word_to, start_ms, end_ms, sentences)
      values (${id}, ${index}, ${r.word_from}, ${r.word_to}, ${r.start_ms}, ${r.end_ms}, ${tx.json(r.sentences as never)})
      on conflict (video_id, part_index) do update set
        word_from = excluded.word_from, word_to = excluded.word_to,
        start_ms = excluded.start_ms, end_ms = excluded.end_ms, sentences = excluded.sentences,
        script = null, script_rev = null, cues = null, audio_path = null, audio_bytes = null, updated_at = now()`;
    return { status: await refreshStatus(tx, d), old };
  });
  if (old) await cleanup(() => storage().remove([old]));
  return status;
}

/** Lưu lời tiếng Việt với phiên bản mới; xóa audio cũ của phần. */
export async function putScript(
  sql: Sql,
  storage: () => AudioStorage,
  id: string,
  index: number,
  script: Cue[],
): Promise<{ status: DubbingStatus; script_rev: string }> {
  const script_rev = randomUUID();
  const { status, old } = await sql.begin(async (tx) => {
    const d = await lockDubbing(tx, id, index);
    const part = await findPart(tx, id, index);
    if (!part) throw new Conflict('Phần này chưa có kết quả ghép câu');
    await tx`
      update yt_translator.dubbing_parts
      set script = ${tx.json(script as never)}, script_rev = ${script_rev},
          cues = null, audio_path = null, audio_bytes = null, updated_at = now()
      where video_id = ${id} and part_index = ${index}`;
    return { status: await refreshStatus(tx, d), old: part.audio_path };
  });
  if (old) await cleanup(() => storage().remove([old]));
  return { status, script_rev };
}

export async function getScript(sql: Sql, id: string, index: number): Promise<DubPartScript> {
  const [d] = await sql<{ voice: string }[]>`select voice from yt_translator.dubbings where video_id = ${id}`;
  const p = d && (await findPart(sql, id, index));
  if (!p) throw new NotFound();
  return {
    start_ms: p.start_ms,
    end_ms: p.end_ms,
    voice: d.voice,
    sentences: p.sentences,
    script: p.script,
    script_rev: p.script_rev,
  };
}

/** Lưu audio nếu `rev` còn là phiên bản hiện hành; không thì báo Conflict và không để lại file. */
export async function putAudio(
  sql: Sql,
  storage: () => AudioStorage,
  id: string,
  index: number,
  r: { script_rev: string; cues: Cue[]; audio: Uint8Array },
): Promise<DubbingStatus> {
  const outdated = () => new Conflict('Lời hoặc giọng của phần này đã thay đổi');
  const part = await findPart(sql, id, index);
  if (!part) throw new NotFound();
  if (part.script_rev !== r.script_rev) throw outdated();
  const path = `${id}/${r.script_rev}/${index}.webm`;
  await storage().put(path, r.audio);
  const status = await sql.begin(async (tx) => {
    const [d] = await tx<DubbingRow[]>`select * from yt_translator.dubbings where video_id = ${id} for update`;
    if (!d) return null;
    const res = await tx`
      update yt_translator.dubbing_parts
      set cues = ${tx.json(r.cues as never)}, audio_path = ${path}, audio_bytes = ${r.audio.byteLength}, updated_at = now()
      where video_id = ${id} and part_index = ${index} and script_rev = ${r.script_rev}`;
    return res.count > 0 ? refreshStatus(tx, d) : null;
  });
  if (status === null) {
    await cleanup(() => storage().remove([path]));
    throw outdated();
  }
  return status;
}

export async function getAudio(
  sql: Sql,
  storage: () => AudioStorage,
  id: string,
  index: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const path = (await findPart(sql, id, index))?.audio_path;
  const data = path ? await storage().get(path) : null;
  if (!data) throw new NotFound();
  return data;
}
