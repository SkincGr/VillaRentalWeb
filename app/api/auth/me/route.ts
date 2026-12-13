import { NextResponse } from 'next/server';
import { query, errorMessage } from '@/lib/db';
import { ensureAccountsTable } from '@/lib/accounts';
import { SESSION_COOKIE, readSession, sessionCookieOptions } from '@/lib/session';

export const dynamic = 'force-dynamic';

// Who is logged in. Also checks that the account still exists, so a deleted account
// is logged out as soon as the page asks (the cookie alone stays valid until it expires).
export async function GET(request: Request) {
  try {
    const session = await readSession(request);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureAccountsTable();
    const rows = await query<{ person_name: string | null; is_admin: boolean }>(
      `select coalesce(o.name, m.name) as person_name, a.is_admin
         from public.user_accounts a
         left join public.owners o on o.owner_aid = a.f_owner_aid
         left join public.managers m on m.manager_aid = a.f_manager_aid
        where lower(a.email) = $1 and a.role = $2 and a.f_owner_aid is not distinct from $3 and a.f_manager_aid is not distinct from $4`,
      [session.email, session.role, session.ownerId ?? null, session.managerId ?? null]
    );
    if (rows.length === 0) {
      const response = NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      response.cookies.set(SESSION_COOKIE, '', { ...sessionCookieOptions, maxAge: 0 });
      return response;
    }

    return NextResponse.json({
      role: session.role,
      ownerId: session.ownerId,
      managerId: session.managerId,
      admin: rows[0].is_admin === true,
      email: session.email,
      name: rows[0].person_name?.trim() || undefined,
    });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
