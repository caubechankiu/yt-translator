import { buildContext, sortCues, toCue, type FinishRequest, type InitVideoRequest, type PutChunkRequest, type VideoDetail, type VideoStatus } from '@yt/shared';
import { ApiError } from '../src/lib/api';

/** Backend giả lập trong bộ nhớ, cùng ngữ nghĩa trạng thái với apps/web. */
export class FakeApi {
  videos = new Map<string, InitVideoRequest & { status: VideoStatus; last_error: string | null }>();
  chunks = new Map<string, Map<number, PutChunkRequest>>();
  calls: string[] = [];

  async getVideo(id: string): Promise<VideoDetail | null> {
    this.calls.push(`GET ${id}`);
    const v = this.videos.get(id);
    if (!v) return null;
    const cs = [...(this.chunks.get(id) ?? new Map()).entries()].sort((a, b) => a[0] - b[0]);
    return {
      video_id: id,
      title: v.title,
      channel: v.channel,
      status: v.status,
      updated_at: new Date().toISOString(),
      source_kind: v.source_kind,
      source_hash: v.source_hash,
      total_chunks: v.total_chunks,
      last_error: v.last_error,
      chunk_indexes: cs.map(([i]) => i),
      cues: cs.flatMap(([, c]) => sortCues(c.cues).map(toCue)),
      contexts: Object.fromEntries(cs.map(([i, c]) => [String(i), buildContext(c.source_lines, c.cues)])),
    };
  }
  async initVideo(id: string, body: InitVideoRequest) {
    this.calls.push(`INIT ${id}`);
    this.videos.set(id, { ...body, status: 'translating', last_error: null });
    if (!this.chunks.has(id)) this.chunks.set(id, new Map());
    return { status: 'translating' };
  }
  async deleteChunks(id: string) {
    this.calls.push(`DELETE ${id}`);
    const n = this.chunks.get(id)?.size ?? 0;
    this.chunks.set(id, new Map());
    return { deleted: n };
  }
  async putChunk(id: string, index: number, body: PutChunkRequest) {
    this.calls.push(`PUT ${id} ${index}`);
    const v = this.videos.get(id);
    if (!v) throw new ApiError('not_found', '404', 404);
    if (index >= v.total_chunks) throw new ApiError('bad_request', '400', 400);
    this.chunks.get(id)!.set(index, body);
    if (this.chunks.get(id)!.size >= v.total_chunks) v.status = 'done';
    return { status: v.status, chunk_count: this.chunks.get(id)!.size };
  }
  async finish(id: string, body: FinishRequest) {
    this.calls.push(`FINISH ${id} ${body.ok ? 'ok' : 'error'}`);
    const v = this.videos.get(id)!;
    v.status = (this.chunks.get(id)?.size ?? 0) >= v.total_chunks ? 'done' : 'partial';
    v.last_error = v.status === 'done' ? null : (body.error ?? null);
    return { status: v.status };
  }
}
