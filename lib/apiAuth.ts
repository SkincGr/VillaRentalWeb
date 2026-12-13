// Server-only checks used inside API routes (the middleware has already required a valid session).
import { NextResponse } from 'next/server';
import { readSession, SessionPayload } from './session';
import { isAdmin } from './access';

/** Returns the session of a manager, or the error response to send back. */
export async function requireManager(request: Request): Promise<SessionPayload | NextResponse> {
  const session = await readSession(request);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (session.role !== 'MANAGER') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  return session;
}

/** Returns the session of the system admin, or the error response to send back. */
export async function requireAdmin(request: Request): Promise<SessionPayload | NextResponse> {
  const session = await requireManager(request);
  if (session instanceof NextResponse) return session;
  return (await isAdmin(session)) ? session : NextResponse.json({ error: 'Forbidden' }, { status: 403 });
}
