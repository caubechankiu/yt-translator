import { NextResponse } from 'next/server';
import { BadRequest } from './validate';
import { NotFound, OutOfRange } from './repo';

export const json = <T>(data: T, status = 200) => NextResponse.json(data, { status });

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new BadRequest('body không phải JSON hợp lệ');
  }
}

/** Bọc route handler: đổi lỗi nghiệp vụ thành mã HTTP. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof BadRequest) return json({ error: e.message }, 400);
    if (e instanceof OutOfRange) return json({ error: 'chunk_index nằm ngoài khoảng 0..total_chunks-1' }, 400);
    if (e instanceof NotFound) return json({ error: 'not_found' }, 404);
    console.error(e);
    return json({ error: 'internal_error' }, 500);
  }
}
