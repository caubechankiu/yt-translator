import type { DubbingStatusResponse } from '@yt/shared';
import { getSql } from '@/lib/db';
import { deleteDubbing, getDubbing, initDubbing } from '@/lib/dub-repo';
import { handle, json, readJson } from '@/lib/http';
import { getStorage } from '@/lib/storage';
import { parseInitDubbing, parseVideoId } from '@/lib/validate';

type Ctx = { params: Promise<{ id: string }> };

export function GET(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const id = parseVideoId((await ctx.params).id);
    return json(await getDubbing(getSql(), id));
  });
}

export function PUT(req: Request, ctx: Ctx) {
  return handle(async () => {
    const id = parseVideoId((await ctx.params).id);
    const body = parseInitDubbing(await readJson(req));
    return json<DubbingStatusResponse>({ status: await initDubbing(getSql(), getStorage, id, body) });
  });
}

export function DELETE(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const id = parseVideoId((await ctx.params).id);
    return json({ deleted: await deleteDubbing(getSql(), getStorage, id) });
  });
}
