import { getSql } from '@/lib/db';
import { getSource } from '@/lib/dub-repo';
import { handle, json } from '@/lib/http';
import { parseVideoId } from '@/lib/validate';

type Ctx = { params: Promise<{ id: string }> };

export function GET(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const id = parseVideoId((await ctx.params).id);
    return json(await getSource(getSql(), id));
  });
}
