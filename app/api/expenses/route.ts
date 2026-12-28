import { NextResponse } from 'next/server';
import { query, EXPENSE_WITH_CATEGORY, errorMessage } from '@/lib/db';
import { allowedHouseIds, requireSession } from '@/lib/access';
import { ensureExpenseReservationColumn } from '@/lib/schema';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// The expenses of the logged-in user's houses, and those houses (for the form)
export async function GET(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  try {
    await ensureExpenseReservationColumn();
    const houseIds = await allowedHouseIds(session);
    const [expenses, categories, houses, reservations] = await Promise.all([
      query(
        `select ${EXPENSE_WITH_CATEGORY} as row from public.expenses e
          where e.f_house_aid = any($1::bigint[]) order by e.dateis desc, e.expenses_aid desc`,
        [houseIds]
      ).then(r => r.map(x => x.row)),
      query('select to_jsonb(c) as row from public.expcategory c order by c.expcategory collate "und-x-icu" asc, c.expcategory_aid')
        .then(r => r.map(x => x.row)),
      query('select to_jsonb(h) as row from public.houses h where h.house_aid = any($1::bigint[]) order by h.house_aid', [houseIds])
        .then(r => r.map(x => x.row)),
      // the rentals an expense can be attached to
      query(
        `select to_jsonb(t) as row from (
           select r.reser_id, r.f_house_aid, r.start_date, r.end_date, r.canceled, c.name as customer_name
             from public.reservations r left join public.customers c on c.custom_id = r.f_custom_id
            where r.f_house_aid = any($1::bigint[]) order by r.start_date desc, r.reser_id desc
         ) t`,
        [houseIds]
      ).then(r => r.map(x => x.row)),
    ]);

    return NextResponse.json({ expenses, categories, houses, reservations }, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
        'Pragma': 'no-cache',
        'Expires': '0',
      }
    });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
