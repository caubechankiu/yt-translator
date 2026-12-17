import type { ListVideosResponse } from '@yt/shared';
import { getSql } from '@/lib/db';
import { handle, json } from '@/lib/http';
import { listVideos } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export function GET() {
  return handle(async () => json<ListVideosResponse>({ videos: await listVideos(getSql()) }));
}
