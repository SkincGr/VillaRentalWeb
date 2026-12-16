import { NextResponse } from 'next/server';
import { query, errorMessage } from '@/lib/db';
import { allowedHouseIds, requireSession } from '@/lib/access';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// The guests a user ticked on the Messages page, kept per user so the choice survives a reload
let tableReady: Promise<unknown> | null = null;
function ensureTable() {
  tableReady ??= query(`
    create table if not exists public.message_selections (
      user_email text not null,
      f_reser_id bigint not null references public.reservations(reser_id) on update cascade on delete cascade,
      created_at timestamptz not null default now(),
      primary key (user_email, f_reser_id)
    )`).catch(err => {
    tableReady = null;
    throw err;
  });
  return tableReady;
}

/** GET - the reservation ids ticked by the logged-in user (only those of houses they may see) */
export async function GET(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  try {
    await ensureTable();
    const houseIds = await allowedHouseIds(session);
    const rows = await query<{ id: number }>(
      `select s.f_reser_id::int as id
         from public.message_selections s
         join public.reservations r on r.reser_id = s.f_reser_id
        where s.user_email = $1 and r.f_house_aid = any($2::bigint[])`,
      [session.email, houseIds]
    );
    return NextResponse.json({ ids: rows.map(r => r.id) });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

/** PUT { ids: number[], selected: boolean } - tick or untick these reservations (houses of the user only) */
export async function PUT(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  try {
    const body = await request.json().catch(() => ({}));
    const ids = Array.isArray(body?.ids)
      ? Array.from(new Set((body.ids as unknown[]).map(Number).filter(n => Number.isInteger(n) && n > 0)))
      : [];
    if (ids.length === 0 || ids.length > 20000 || typeof body?.selected !== 'boolean') {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }

    await ensureTable();
    if (body.selected) {
      const houseIds = await allowedHouseIds(session);
      await query(
        `insert into public.message_selections (user_email, f_reser_id)
         select $1, r.reser_id from public.reservations r
          where r.reser_id = any($2::bigint[]) and r.f_house_aid = any($3::bigint[])
         on conflict do nothing`,
        [session.email, ids, houseIds]
      );
    } else {
      await query('delete from public.message_selections where user_email = $1 and f_reser_id = any($2::bigint[])', [session.email, ids]);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
