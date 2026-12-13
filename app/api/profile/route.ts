import { NextResponse } from 'next/server';
import { query, errorMessage } from '@/lib/db';
import { readSession } from '@/lib/session';
import { allowedHouseIds } from '@/lib/access';

export const dynamic = 'force-dynamic';

// GET /api/profile?role=MANAGER|OWNER&id=<number>
// Returns the profile row (managers/owners) and the ids of the houses assigned to it.
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const role = searchParams.get('role');
    const id = Number(searchParams.get('id'));

    if ((role !== 'MANAGER' && role !== 'OWNER') || !Number.isInteger(id)) {
      return NextResponse.json({ error: 'Invalid role or id' }, { status: 400 });
    }

    // A user may only read their own profile
    const session = await readSession(request);
    const ownId = session?.role === 'MANAGER' ? session.managerId : session?.ownerId;
    if (!session || session.role !== role || ownId !== id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const [profileRows, houseRows] = role === 'MANAGER'
      ? await Promise.all([
          query('select to_jsonb(m) as row from public.managers m where m.manager_aid = $1', [id]),
          query('select f_house_aid from public.manager_to_house where f_manager_aid = $1', [id]),
        ])
      : await Promise.all([
          query('select to_jsonb(o) as row from public.owners o where o.owner_aid = $1', [id]),
          query('select f_house_aid from public.house_owners where f_owner_aid = $1', [id]),
        ]);

    return NextResponse.json({
      profile: profileRows[0]?.row ?? null,
      // the admin sees every house, everybody else the houses linked to them
      houseIds: session.role === 'MANAGER' ? await allowedHouseIds(session) : houseRows.map((r: any) => Number(r.f_house_aid)),
    });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
