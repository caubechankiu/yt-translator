import { getSql } from '@/lib/db';
import { getScript, putScript } from '@/lib/dub-repo';
import { handle, json, readJson } from '@/lib/http';
import { getStorage } from '@/lib/storage';
import { parseChunkIndex, parsePutScript, parseVideoId } from '@/lib/validate';

type Ctx = { params: Promise<{ id: string; index: string }> };

export function GET(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const p = await ctx.params;
    const id = parseVideoId(p.id);
    const index = parseChunkIndex(p.index);
    return json(await getScript(getSql(), id, index));
  });
}

export function PUT(req: Request, ctx: Ctx) {
  return handle(async () => {
    const p = await ctx.params;
    const id = parseVideoId(p.id);
    const index = parseChunkIndex(p.index);
    const { script } = parsePutScript(await readJson(req));
    return json(await putScript(getSql(), getStorage, id, index, script));
  });
}
