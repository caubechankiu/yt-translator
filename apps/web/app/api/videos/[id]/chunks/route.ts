import { getSql } from '@/lib/db';
import { handle, json } from '@/lib/http';
import { deleteChunks } from '@/lib/repo';
import { parseVideoId } from '@/lib/validate';

type Ctx = { params: Promise<{ id: string }> };

export function DELETE(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const id = parseVideoId((await ctx.params).id);
    return json({ deleted: await deleteChunks(getSql(), id) });
  });
}
