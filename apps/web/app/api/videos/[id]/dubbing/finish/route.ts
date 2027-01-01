import type { DubbingStatusResponse } from '@yt/shared';
import { getSql } from '@/lib/db';
import { stopDubbing } from '@/lib/dub-repo';
import { handle, json, readJson } from '@/lib/http';
import { parseStopDubbing, parseVideoId } from '@/lib/validate';

type Ctx = { params: Promise<{ id: string }> };

export function POST(req: Request, ctx: Ctx) {
  return handle(async () => {
    const id = parseVideoId((await ctx.params).id);
    const { error } = parseStopDubbing(await readJson(req));
    return json<DubbingStatusResponse>({ status: await stopDubbing(getSql(), id, error) });
  });
}
