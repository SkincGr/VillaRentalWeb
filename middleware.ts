import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/session';
import { managersOnly } from '@/lib/permissions';


export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const isApi = pathname.startsWith('/api');

  // Static files and Next.js internals (never API routes: a dot in an API path is no excuse)
  if (
    pathname.startsWith('/_next') ||
    (!isApi && pathname.includes('.')) ||
    pathname === '/favicon.ico'
  ) {
    return NextResponse.next();
  }

  // The login page and the endpoints that create / end a session work without a session
  if (pathname === '/login' || pathname === '/api/auth/login' || pathname === '/api/auth/logout') {
    return NextResponse.next();
  }

  const session = await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);

  if (!session) {
    if (isApi) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.redirect(new URL('/login', request.url));
  }

  if (isApi && session.role !== 'MANAGER' && managersOnly(pathname, request.method)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
