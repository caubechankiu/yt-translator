// Chạy các file migrations/*.sql theo thứ tự, mỗi file một transaction.
// Mọi bảng (kể cả bảng theo dõi migration) nằm trong schema yt_translator.
// Dùng: DATABASE_URL=... node scripts/migrate.mjs
// Nên dùng kết nối trực tiếp hoặc session pooler (cổng 5432) khi chạy migration.
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const SCHEMA = 'yt_translator';
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Thiếu DATABASE_URL');
  process.exit(1);
}
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const sql = postgres(url, { prepare: false, max: 1, onnotice: () => {} });

try {
  const [exists] = await sql`select 1 from pg_namespace where nspname = ${SCHEMA}`;
  if (!exists) await sql.unsafe(`create schema ${SCHEMA}`);
  await sql.unsafe(`create table if not exists ${SCHEMA}.schema_migrations (
    name text primary key, applied_at timestamptz not null default now())`);
  const done = new Set((await sql`select name from yt_translator.schema_migrations`).map((r) => r.name));
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    if (done.has(f)) continue;
    const body = await readFile(join(dir, f), 'utf8');
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`insert into yt_translator.schema_migrations (name) values (${f})`;
    });
    console.log(`đã chạy ${f}`);
  }
  console.log('migration xong');
} finally {
  await sql.end();
}
