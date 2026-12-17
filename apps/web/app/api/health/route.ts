import { getSql } from '@/lib/db';
import { handle, json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export function GET() {
  return handle(async () => {
    const [row] = await getSql()`select 1 as ok`;
    return json({ db: row?.ok === 1 ? 'ok' : 'unexpected' });
  });
}
