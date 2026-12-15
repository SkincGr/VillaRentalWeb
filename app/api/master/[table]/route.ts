import { NextResponse } from 'next/server';
import { query, insertRow, updateRows, withTransaction, CUSTOMER_WITH_NATIONALITY, errorMessage } from '@/lib/db';
import { allowedHouseIds, customerInScope, customerInScopeSql, forbidden, hiddenManagerIds, isAdmin, requireSession } from '@/lib/access';
import { ensureAccountsTable } from '@/lib/accounts';
import { MANAGER_ONLY_WRITE_TABLES } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

// Whitelist of tables editable from the master-data page. Only these tables, columns and
// filter columns are ever interpolated into SQL; all values are bound parameters.
// `order` is a ready-made, trusted ORDER BY expression (text columns use ICU collation to match
// the case/space-insensitive ordering the previous Supabase database produced).
// `scope` limits what a user gets back to their own houses ($1 = the allowed house ids);
// `ownerScope` replaces it for owners, who additionally only see the people tied to those houses.
const TABLES: Record<string, { pk: string; columns: string[]; order: string; filters: string[]; scope?: string; ownerScope?: string }> = {
  customers: { pk: 'custom_id', columns: ['name', 'email', 'phone', 'f_nationallity_aid'], order: 't.name collate "und-x-icu", t.custom_id', filters: ['custom_id'] },
  platforms: { pk: 'platform_id', columns: ['name', 'commission', 'plat_commission', 'tax_able', 'payment_way'], order: 't.name collate "und-x-icu", t.platform_id', filters: ['platform_id'] },
  nationality: { pk: 'nationality_aid', columns: ['nationality', 'symbol'], order: 't.nationality collate "und-x-icu", t.nationality_aid', filters: ['nationality_aid'] },
  houses: { pk: 'house_aid', columns: ['house_name', 'f_city_aid'], order: 't.house_aid', filters: ['house_aid'], scope: 't.house_aid = any($1::bigint[])' },
  owners: {
    pk: 'owner_aid', columns: ['name', 'email', 'phone', 'f_nationality_aid', 'is_company'], order: 't.name collate "und-x-icu", t.owner_aid', filters: ['owner_aid'],
    ownerScope: 't.owner_aid in (select f_owner_aid from public.house_owners where f_house_aid = any($1::bigint[]))',
  },
  managers: {
    pk: 'manager_aid', columns: ['name', 'email', 'phone', 'f_nationality_aid'], order: 't.name collate "und-x-icu", t.manager_aid', filters: ['manager_aid'],
    ownerScope: 't.manager_aid in (select f_manager_aid from public.manager_to_house where f_house_aid = any($1::bigint[]))',
  },
  // Read-only here: links are written together, in one transaction, by /api/master/house-relations
  house_owners: { pk: 'house_owners_id', columns: [], order: 't.f_house_aid, t.house_owners_id', filters: [], scope: 't.f_house_aid = any($1::bigint[])' },
  manager_to_house: { pk: 'manager_to_house_aid', columns: [], order: 't.f_house_aid, t.manager_to_house_aid', filters: [], scope: 't.f_house_aid = any($1::bigint[])' },
  owner_group: { pk: 'owner_group_aid', columns: [], order: 't.group_aid, t.owner_group_aid', filters: [], scope: 'false' },
  house_to_periods: {
    pk: 'house_to_periods_ais',
    columns: ['f_house_aid', 'start_month', 'start_day', 'end_month', 'end_day', 'efective_startyear', 'efective_endyear'],
    order: 't.efective_startyear, t.house_to_periods_ais',
    filters: ['house_to_periods_ais', 'f_house_aid'],
    scope: 't.f_house_aid = any($1::bigint[])',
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

export async function GET(request: Request, { params }: Ctx) {
  const cfg = TABLES[params.table];
  if (!cfg) return NextResponse.json({ error: 'Unknown table' }, { status: 404 });
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  try {
    const houseIds = await allowedHouseIds(session);
    const rows = params.table === 'customers'
      ? await query(
          `select ${CUSTOMER_WITH_NATIONALITY} as row from public.customers c
            where ${customerInScopeSql('c', '$1')} order by c.name collate "und-x-icu" asc, c.custom_id`,
          [houseIds]
        )
      : await (() => {
          const scope = session.role === 'OWNER' && cfg.ownerScope ? cfg.ownerScope : cfg.scope;
          return scope
            ? query(`select to_jsonb(t) as row from public."${params.table}" t where ${scope} order by ${cfg.order}`, scope === 'false' ? [] : [houseIds])
            : query(`select to_jsonb(t) as row from public."${params.table}" t order by ${cfg.order}`);
        })();
    // A hidden manager (system admin) shows up only for their own login
    if (params.table === 'managers') {
      const hidden = new Set(await hiddenManagerIds(session));
      return NextResponse.json({ data: rows.map(r => r.row).filter((m: any) => !hidden.has(Number(m.manager_aid))) });
    }
    return NextResponse.json({ data: rows.map(r => r.row) });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: Ctx) {
  const cfg = TABLES[params.table];
  if (!cfg) return NextResponse.json({ error: 'Unknown table' }, { status: 404 });
  if (cfg.columns.length === 0) return NextResponse.json({ error: 'Table is read-only' }, { status: 405 });
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  if (MANAGER_ONLY_WRITE_TABLES.includes(params.table) && session.role !== 'MANAGER') return forbidden();
  try {
    const body = await request.json();
    const data = pick(body?.data, cfg.columns);

    // A period can only be added to one of your houses
    if (params.table === 'house_to_periods' && !(await allowedHouseIds(session)).includes(Number(data.f_house_aid))) {
      return forbidden();
    }

    // A manager who creates a house supervises it (otherwise they could not even see it)
    if (params.table === 'houses') {
      const row = await withTransaction(async run => {
        const [created] = await run(
          'insert into public.houses (house_name, f_city_aid) values ($1, $2) returning to_jsonb(houses.*) as row',
          [data.house_name ?? null, data.f_city_aid ?? null]
        );
        // The creator becomes a manager of the house, admin or not. Only the hidden admin must not
        // leave a trace in the links.
        const [own] = await run(
          'select is_hidden from public.user_accounts where f_manager_aid = $1 and lower(email) = $2',
          [session.managerId, session.email]
        );
        if (own?.is_hidden !== true) {
          await run('insert into public.manager_to_house (f_manager_aid, f_house_aid) values ($1, $2)', [session.managerId, created.row.house_aid]);
        }
        return created.row;
      });
      return NextResponse.json({ data: row });
    }

    const row = await insertRow(params.table, data);
    return NextResponse.json({ data: row });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

// Body: { where: { <filter column>: value }, data: { ...columns } }
export async function PATCH(request: Request, { params }: Ctx) {
  const cfg = TABLES[params.table];
  if (!cfg) return NextResponse.json({ error: 'Unknown table' }, { status: 404 });
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  if (MANAGER_ONLY_WRITE_TABLES.includes(params.table) && session.role !== 'MANAGER') return forbidden();
  try {
    const body = await request.json();
    const where = pick(body?.where, cfg.filters);
    const data = pick(body?.data, cfg.columns);
    if (Object.keys(where).length === 0 || Object.keys(data).length === 0) {
      return NextResponse.json({ error: 'Missing where or data' }, { status: 400 });
    }

    // Houses, their periods and customers can only be changed within your own scope
    const houseIds = await allowedHouseIds(session);
    if (params.table === 'managers' && (await hiddenManagerIds(session)).includes(Number(where.manager_aid))) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    if (params.table === 'houses' && !houseIds.includes(Number(where.house_aid))) return forbidden();
    if (params.table === 'customers' && !(await customerInScope(Number(where.custom_id), houseIds))) return forbidden();
    if (params.table === 'house_to_periods') {
      let periodHouse = where.f_house_aid !== undefined ? Number(where.f_house_aid) : NaN;
      if (where.f_house_aid === undefined) {
        const found = await query<{ f_house_aid: string }>('select f_house_aid from public.house_to_periods where house_to_periods_ais = $1', [where.house_to_periods_ais]);
        periodHouse = found.length ? Number(found[0].f_house_aid) : NaN;
      }
      if (!houseIds.includes(periodHouse)) return forbidden();
      if (data.f_house_aid !== undefined && !houseIds.includes(Number(data.f_house_aid))) return forbidden();
    }

    const rows = await updateRows(params.table, where, data);
    return NextResponse.json({ data: rows });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

// Body: { where: { manager_aid } } — removes a manager (their login account and house links go with them).
// Only managers can be removed here; owners, houses and the rest are deliberately not deletable from this page.
export async function DELETE(request: Request, { params }: Ctx) {
  if (params.table !== 'managers') return NextResponse.json({ error: 'Not allowed' }, { status: 405 });
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  if (session.role !== 'MANAGER') return forbidden();
  try {
    const body = await request.json().catch(() => ({}));
    const managerId = Number(body?.where?.manager_aid);
    if (!Number.isInteger(managerId) || managerId <= 0) {
      return NextResponse.json({ error: 'Invalid manager' }, { status: 400 });
    }
    if ((await hiddenManagerIds(session)).includes(managerId)) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    if (managerId === session.managerId) {
      return NextResponse.json({ error: 'Δεν μπορείς να διαγράψεις τον εαυτό σου' }, { status: 400 });
    }

    // An admin's account is the admin's to remove, and the system keeps at least one admin
    await ensureAccountsTable();
    const account = await query<{ is_admin: boolean }>('select is_admin from public.user_accounts where f_manager_aid = $1', [managerId]);
    if (account[0]?.is_admin) {
      if (!(await isAdmin(session))) return NextResponse.json({ error: 'Μόνο ο admin του συστήματος διαγράφει έναν admin' }, { status: 403 });
      const others = await query('select 1 from public.user_accounts where is_admin and f_manager_aid is distinct from $1', [managerId]);
      if (others.length === 0) return NextResponse.json({ error: 'Πρέπει να υπάρχει τουλάχιστον ένας admin' }, { status: 400 });
    }

    // A house must not be left without a supervising manager
    const alone = await query<{ house_name: string | null }>(
      `select h.house_name from public.manager_to_house m
         join public.houses h on h.house_aid = m.f_house_aid
        where m.f_manager_aid = $1
          and not exists (select 1 from public.manager_to_house o where o.f_house_aid = m.f_house_aid and o.f_manager_aid <> $1)`,
      [managerId]
    );
    if (alone.length > 0) {
      const names = alone.map(h => h.house_name?.trim()).join(', ');
      return NextResponse.json(
        { error: `Ο διαχειριστής είναι ο μόνος που εποπτεύει: ${names}. Όρισε πρώτα άλλον στις Σχέσεις Σπιτιών.` },
        { status: 409 }
      );
    }

    await withTransaction(async run => {
      await run('delete from public.user_accounts where f_manager_aid = $1', [managerId]);
      await run('delete from public.manager_to_house where f_manager_aid = $1', [managerId]);
      await run('delete from public.managers where manager_aid = $1', [managerId]);
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
