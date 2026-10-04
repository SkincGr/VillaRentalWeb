import { NextResponse } from 'next/server';
import { query, insertRow, updateRows, CUSTOMER_WITH_NATIONALITY, errorMessage } from '@/lib/db';

export const dynamic = 'force-dynamic';

// Whitelist of tables editable from the master-data page. Only these tables, columns and
// filter columns are ever interpolated into SQL; all values are bound parameters.
// `order` is a ready-made, trusted ORDER BY expression (text columns use ICU collation to match
// the case/space-insensitive ordering the previous Supabase database produced).
const TABLES: Record<string, { pk: string; columns: string[]; order: string; filters: string[] }> = {
  customers: { pk: 'custom_id', columns: ['name', 'email', 'phone', 'f_nationallity_aid'], order: 't.name collate "und-x-icu", t.custom_id', filters: ['custom_id'] },
  platforms: { pk: 'platform_id', columns: ['name', 'commission', 'plat_commission', 'tax_able', 'payment_way'], order: 't.name collate "und-x-icu", t.platform_id', filters: ['platform_id'] },
  nationality: { pk: 'nationality_aid', columns: ['nationality', 'symbol'], order: 't.nationality collate "und-x-icu", t.nationality_aid', filters: ['nationality_aid'] },
  houses: { pk: 'house_aid', columns: ['house_name', 'f_city_aid'], order: 't.house_aid', filters: ['house_aid'] },
  owners: { pk: 'owner_aid', columns: ['name', 'email', 'phone', 'f_nationality_aid', 'is_company'], order: 't.name collate "und-x-icu", t.owner_aid', filters: ['owner_aid'] },
  house_to_periods: {
    pk: 'house_to_periods_ais',
    columns: ['f_house_aid', 'start_month', 'start_day', 'end_month', 'end_day', 'efective_startyear', 'efective_endyear'],
    order: 't.efective_startyear, t.house_to_periods_ais',
    filters: ['house_to_periods_ais', 'f_house_aid'],
  },
};

type Ctx = { params: { table: string } };

function pick(data: Record<string, unknown> | undefined, allowed: string[]) {
  const out: Record<string, unknown> = {};
  for (const key of allowed) {
    if (data && key in data) out[key] = data[key];
  }
  return out;
}

export async function GET(_req: Request, { params }: Ctx) {
  const cfg = TABLES[params.table];
  if (!cfg) return NextResponse.json({ error: 'Unknown table' }, { status: 404 });
  try {
    const rows = params.table === 'customers'
      ? await query(`select ${CUSTOMER_WITH_NATIONALITY} as row from public.customers c order by c.name collate "und-x-icu" asc, c.custom_id`)
      : await query(`select to_jsonb(t) as row from public."${params.table}" t order by ${cfg.order}`);
    return NextResponse.json({ data: rows.map(r => r.row) });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: Ctx) {
  const cfg = TABLES[params.table];
  if (!cfg) return NextResponse.json({ error: 'Unknown table' }, { status: 404 });
  try {
    const body = await request.json();
    const row = await insertRow(params.table, pick(body?.data, cfg.columns));
    return NextResponse.json({ data: row });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

// Body: { where: { <filter column>: value }, data: { ...columns } }
export async function PATCH(request: Request, { params }: Ctx) {
  const cfg = TABLES[params.table];
  if (!cfg) return NextResponse.json({ error: 'Unknown table' }, { status: 404 });
  try {
    const body = await request.json();
    const where = pick(body?.where, cfg.filters);
    const data = pick(body?.data, cfg.columns);
    if (Object.keys(where).length === 0 || Object.keys(data).length === 0) {
      return NextResponse.json({ error: 'Missing where or data' }, { status: 400 });
    }
    const rows = await updateRows(params.table, where, data);
    return NextResponse.json({ data: rows });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
