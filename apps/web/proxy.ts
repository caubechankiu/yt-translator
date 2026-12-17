import { NextResponse, type NextRequest } from 'next/server';
import { API_KEY_HEADER, isValidApiKey } from './lib/auth';

/** Xác thực `x-api-key` cho mọi request tới /api/*. */
export function proxy(request: NextRequest) {
  if (!isValidApiKey(request.headers.get(API_KEY_HEADER))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: '/api/:path*',
};
