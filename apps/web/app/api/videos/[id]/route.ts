import { getSql } from '@/lib/db';
import { handle, json, readJson } from '@/lib/http';
import { getVideo, initVideo } from '@/lib/repo';
import { parseInitVideo, parseVideoId } from '@/lib/validate';

type Ctx = { params: Promise<{ id: string }> };

export function GET(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const id = parseVideoId((await ctx.params).id);
    return json(await getVideo(getSql(), id));
  });
}

export function PUT(req: Request, ctx: Ctx) {
  return handle(async () => {
    const id = parseVideoId((await ctx.params).id);
    const body = parseInitVideo(await readJson(req));
    return json({ status: await initVideo(getSql(), id, body) });
  });
}
