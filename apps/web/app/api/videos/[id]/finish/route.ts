import type { FinishResponse } from '@yt/shared';
import { getSql } from '@/lib/db';
import { handle, json, readJson } from '@/lib/http';
import { finishVideo } from '@/lib/repo';
import { parseFinish, parseVideoId } from '@/lib/validate';

type Ctx = { params: Promise<{ id: string }> };

export function POST(req: Request, ctx: Ctx) {
  return handle(async () => {
    const id = parseVideoId((await ctx.params).id);
    const body = parseFinish(await readJson(req));
    return json<FinishResponse>({ status: await finishVideo(getSql(), id, body) });
  });
}
