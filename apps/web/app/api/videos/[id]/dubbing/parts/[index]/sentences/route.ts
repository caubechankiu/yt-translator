import type { DubbingStatusResponse } from '@yt/shared';
import { getSql } from '@/lib/db';
import { putSentences } from '@/lib/dub-repo';
import { handle, json, readJson } from '@/lib/http';
import { getStorage } from '@/lib/storage';
import { parseChunkIndex, parsePutSentences, parseVideoId } from '@/lib/validate';

type Ctx = { params: Promise<{ id: string; index: string }> };

export function PUT(req: Request, ctx: Ctx) {
  return handle(async () => {
    const p = await ctx.params;
    const id = parseVideoId(p.id);
    const index = parseChunkIndex(p.index);
    const body = parsePutSentences(await readJson(req));
    return json<DubbingStatusResponse>({ status: await putSentences(getSql(), getStorage, id, index, body) });
  });
}
