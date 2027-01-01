import type { DubbingStatusResponse } from '@yt/shared';
import { getSql } from '@/lib/db';
import { getAudio, putAudio } from '@/lib/dub-repo';
import { handle, json } from '@/lib/http';
import { AUDIO_TYPE, getStorage } from '@/lib/storage';
import { parseChunkIndex, parsePutAudio, parseVideoId } from '@/lib/validate';

type Ctx = { params: Promise<{ id: string; index: string }> };

export function GET(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const p = await ctx.params;
    const id = parseVideoId(p.id);
    const index = parseChunkIndex(p.index);
    const data = await getAudio(getSql(), getStorage, id, index);
    return new Response(data, { headers: { 'content-type': AUDIO_TYPE, 'cache-control': 'private, no-store' } });
  });
}

export function PUT(req: Request, ctx: Ctx) {
  return handle(async () => {
    const p = await ctx.params;
    const id = parseVideoId(p.id);
    const index = parseChunkIndex(p.index);
    const body = await parsePutAudio(req);
    return json<DubbingStatusResponse>({ status: await putAudio(getSql(), getStorage, id, index, body) });
  });
}
