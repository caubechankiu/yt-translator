import type { PutChunkResponse } from '@yt/shared';
import { getSql } from '@/lib/db';
import { handle, json, readJson } from '@/lib/http';
import { putChunk } from '@/lib/repo';
import { parseChunkIndex, parsePutChunk, parseVideoId } from '@/lib/validate';

type Ctx = { params: Promise<{ id: string; index: string }> };

export function PUT(req: Request, ctx: Ctx) {
  return handle(async () => {
    const p = await ctx.params;
    const id = parseVideoId(p.id);
    const index = parseChunkIndex(p.index);
    const body = parsePutChunk(await readJson(req));
    return json<PutChunkResponse>(await putChunk(getSql(), id, index, body));
  });
}
