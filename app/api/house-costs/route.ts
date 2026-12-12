import { NextResponse } from 'next/server';
import { query, errorMessage } from '@/lib/db';
import { allowedHouseIds, forbidden, requireSession } from '@/lib/access';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Running costs of one rental week, per house (used by the income projection)
let tableReady: Promise<unknown> | null = null;
function ensureTable() {
  tableReady ??= query(`
    create table if not exists public.house_weekly_costs (
      f_house_aid bigint primary key references public.houses(house_aid) on update cascade on delete cascade,
      cleaning numeric(10,2) not null default 0,
      housekeeper numeric(10,2) not null default 0,
      laundry numeric(10,2) not null default 0,
      electricity numeric(10,2) not null default 0,
      updated_at timestamptz not null default now()
    )`).catch(err => {
    tableReady = null;
    throw err;
  });
  return tableReady;
}

const FIELDS = ['cleaning', 'housekeeper', 'laundry', 'electricity'] as const;
const MAX_AMOUNT = 100000;

// The costs of the houses of the logged-in user
export async function GET(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  try {
    await ensureTable();
    const houseIds = await allowedHouseIds(session);
    const costs = await query(
      `select f_house_aid::int as house_aid, cleaning::float8 as cleaning, housekeeper::float8 as housekeeper,
              laundry::float8 as laundry, electricity::float8 as electricity
         from public.house_weekly_costs where f_house_aid = any($1::bigint[]) order by f_house_aid`,
      [houseIds]
    );
    return NextResponse.json({ costs });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

// Body: { houseId, cleaning, housekeeper, laundry, electricity } — creates or replaces the costs of one house
export async function PUT(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  try {
    const body = await request.json().catch(() => ({}));
    const houseId = Number(body?.houseId);
    if (!Number.isInteger(houseId) || houseId <= 0) {
      return NextResponse.json({ error: 'Invalid houseId' }, { status: 400 });
    }
    const values = FIELDS.map(field => Number(body?.[field] ?? 0));
    if (!values.every(v => Number.isFinite(v) && v >= 0 && v <= MAX_AMOUNT)) {
      return NextResponse.json({ error: `Τα ποσά πρέπει να είναι από 0 έως ${MAX_AMOUNT}` }, { status: 400 });
    }

    await ensureTable();
    if (!(await allowedHouseIds(session)).includes(houseId)) return forbidden();

    await query(
      `insert into public.house_weekly_costs (f_house_aid, cleaning, housekeeper, laundry, electricity)
       values ($1, $2, $3, $4, $5)
       on conflict (f_house_aid) do update set
         cleaning = excluded.cleaning, housekeeper = excluded.housekeeper,
         laundry = excluded.laundry, electricity = excluded.electricity, updated_at = now()`,
      [houseId, ...values]
    );
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
