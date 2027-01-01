import { getSql } from '@/lib/db';
import { purgeAudio } from '@/lib/dub-repo';
import { handle, json } from '@/lib/http';
import { deleteChunks } from '@/lib/repo';
import { getStorage } from '@/lib/storage';
import { parseVideoId } from '@/lib/validate';

type Ctx = { params: Promise<{ id: string }> };

export function DELETE(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const id = parseVideoId((await ctx.params).id);
    const { deleted, had_dubbing } = await deleteChunks(getSql(), id);
    if (had_dubbing) await purgeAudio(getStorage, id);
    return json({ deleted });
  });
}
