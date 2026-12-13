// Server-only: which houses (and therefore which reservations and customers) a session may touch.
// The houses come from the database on every request, never from the browser:
//   owner   -> houses linked in house_owners
//   manager -> houses linked in manager_to_house
import { NextResponse } from 'next/server';
import { query } from './db';
import { ensureAccountsTable } from './accounts';
import { readSession, SessionPayload } from './session';

/** The session of the request, or the 401 response to send back. */
export async function requireSession(request: Request): Promise<SessionPayload | NextResponse> {
  const session = await readSession(request);
  return session ?? NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

export const forbidden = () => NextResponse.json({ error: 'Forbidden' }, { status: 403 });

/**
 * The system admin is a manager whose account is flagged is_admin. It is read from the database
 * on every call (never from the cookie), so taking the flag away works at once.
 */
export async function isAdmin(session: SessionPayload): Promise<boolean> {
  if (session.role !== 'MANAGER') return false;
  await ensureAccountsTable();
  const rows = await query<{ is_admin: boolean }>(
    'select is_admin from public.user_accounts where f_manager_aid = $1 and lower(email) = $2',
    [session.managerId, session.email]
  );
  return rows[0]?.is_admin === true;
}

/** Managers whose account is hidden from this session (everybody's but their own). */
export async function hiddenManagerIds(session: SessionPayload): Promise<number[]> {
  await ensureAccountsTable();
  const rows = await query<{ id: string }>(
    'select f_manager_aid as id from public.user_accounts where is_hidden and f_manager_aid is not null and f_manager_aid is distinct from $1',
    [session.role === 'MANAGER' ? session.managerId : null]
  );
  return rows.map(r => Number(r.id));
}

export async function allowedHouseIds(session: SessionPayload): Promise<number[]> {
  // The admin sees every house
  if (await isAdmin(session)) {
    return (await query<{ id: string }>('select house_aid as id from public.houses')).map(r => Number(r.id));
  }
  const rows = session.role === 'MANAGER'
    ? await query<{ id: string }>('select f_house_aid as id from public.manager_to_house where f_manager_aid = $1', [session.managerId])
    : await query<{ id: string }>('select f_house_aid as id from public.house_owners where f_owner_aid = $1', [session.ownerId]);
  return rows.map(r => Number(r.id));
}

/**
 * A customer is in scope when somebody reserved for them in one of the houses, or when they
 * have no reservation at all yet (just created, about to get one). $N is the allowed house ids.
 */
export function customerInScopeSql(alias: string, housesParam: string): string {
  return `(exists (select 1 from public.reservations r where r.f_custom_id = ${alias}.custom_id and r.f_house_aid = any(${housesParam}::bigint[]))
     or not exists (select 1 from public.reservations r where r.f_custom_id = ${alias}.custom_id))`;
}

export async function customerInScope(customerId: number, houseIds: number[]): Promise<boolean> {
  const rows = await query(
    `select 1 from public.customers c where c.custom_id = $1 and ${customerInScopeSql('c', '$2')}`,
    [customerId, houseIds]
  );
  return rows.length > 0;
}

/** The reservation's house and customer, or null when it does not exist. */
export async function reservationOwnership(reserId: number) {
  const rows = await query<{ f_house_aid: string | null; f_custom_id: string | null }>(
    'select f_house_aid, f_custom_id from public.reservations where reser_id = $1',
    [reserId]
  );
  if (rows.length === 0) return null;
  return {
    houseId: rows[0].f_house_aid === null ? null : Number(rows[0].f_house_aid),
    customerId: rows[0].f_custom_id === null ? null : Number(rows[0].f_custom_id),
  };
}

/**
 * For routes that act on an existing reservation: null when the session may use it,
 * otherwise the error response (404 when missing, 403 when it belongs to another house).
 */
export async function denyUnlessReservationAllowed(request: Request, reserId: unknown): Promise<NextResponse | null> {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  const id = Number(reserId);
  if (!Number.isInteger(id)) return NextResponse.json({ error: 'Invalid reser_id' }, { status: 400 });

  const reservation = await reservationOwnership(id);
  if (!reservation) return NextResponse.json({ error: 'Reservation not found' }, { status: 404 });
  const houses = await allowedHouseIds(session);
  return reservation.houseId !== null && houses.includes(reservation.houseId) ? null : forbidden();
}

/** The house of an expense, or null when the expense does not exist. */
export async function expenseHouse(expenseId: number): Promise<{ houseId: number | null } | null> {
  const rows = await query<{ f_house_aid: string | null }>(
    'select f_house_aid from public.expenses where expenses_aid = $1',
    [expenseId]
  );
  if (rows.length === 0) return null;
  return { houseId: rows[0].f_house_aid === null ? null : Number(rows[0].f_house_aid) };
}

/** For routes that act on an existing expense: null when allowed, otherwise the error response. */
export async function denyUnlessExpenseAllowed(request: Request, expenseId: unknown): Promise<NextResponse | null> {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  const id = Number(expenseId);
  if (!Number.isInteger(id)) return NextResponse.json({ error: 'Invalid expenses_aid' }, { status: 400 });

  const expense = await expenseHouse(id);
  if (!expense) return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
  const houses = await allowedHouseIds(session);
  return expense.houseId !== null && houses.includes(expense.houseId) ? null : forbidden();
}
