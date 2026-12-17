import postgres from 'postgres';

type Sql = ReturnType<typeof postgres>;

const g = globalThis as unknown as { __ytSql?: Sql };

/**
 * Kết nối Postgres dùng chung. Đi qua Supabase transaction pooler (cổng 6543),
 * nên phải tắt prepared statements (`prepare: false`).
 */
export function getSql(): Sql {
  if (!g.__ytSql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL chưa được cấu hình');
    g.__ytSql = postgres(url, {
      prepare: false,
      max: Number(process.env.DATABASE_POOL_MAX ?? 3),
      idle_timeout: 20,
      connect_timeout: 10,
    });
  }
  return g.__ytSql;
}

export type { Sql };
