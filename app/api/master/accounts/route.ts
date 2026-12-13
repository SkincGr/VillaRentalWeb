import { NextResponse } from 'next/server';
import { query, errorMessage } from '@/lib/db';
import { requireManager } from '@/lib/apiAuth';
import { hiddenManagerIds, isAdmin } from '@/lib/access';
import {
  AccountRole,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  ensureAccountsTable,
  hashPassword,
  isValidEmail,
  normalizeEmail,
} from '@/lib/accounts';

export const dynamic = 'force-dynamic';

const isId = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;
const isRole = (v: unknown): v is AccountRole => v === 'OWNER' || v === 'MANAGER';
const personColumn = (role: AccountRole) => (role === 'OWNER' ? 'f_owner_aid' : 'f_manager_aid');

// Lists the accounts. The password hash is never returned.
export async function GET(request: Request) {
  const denied = await requireManager(request);
  if (denied instanceof NextResponse) return denied;
  try {
    await ensureAccountsTable();
    // The account of a hidden admin is listed for nobody but its own user
    const hidden = await hiddenManagerIds(denied);
    const rows = await query(
      `select a.account_aid, a.email, a.role, a.f_owner_aid, a.f_manager_aid, a.is_admin
         from public.user_accounts a
        where a.f_manager_aid is null or a.f_manager_aid <> all($1::bigint[]) order by a.account_aid`,
      [hidden]
    );
    return NextResponse.json({ data: rows });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

// Creates the login account of an owner/manager, or updates it.
// Body: { role, personId, email, password?, admin? }; the password is required for a new account,
// and an empty one keeps the current password of an existing account.
// Only the system admin can make (or stop) an admin, and only the admin can touch an admin's account.
export async function POST(request: Request) {
  const denied = await requireManager(request);
  if (denied instanceof NextResponse) return denied;
  try {
    const callerIsAdmin = await isAdmin(denied);
    const body = await request.json().catch(() => ({}));
    if (body?.role === 'MANAGER' && (await hiddenManagerIds(denied)).includes(Number(body?.personId))) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    const { role, personId } = body ?? {};
    const email = normalizeEmail(body?.email);
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!isRole(role) || !isId(personId)) {
      return NextResponse.json({ error: 'Invalid role or personId' }, { status: 400 });
    }
    if (!isValidEmail(email)) {
      return NextResponse.json({ error: 'Μη έγκυρο email' }, { status: 400 });
    }
    if (password && (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH)) {
      return NextResponse.json({ error: `Ο κωδικός πρέπει να έχει τουλάχιστον ${MIN_PASSWORD_LENGTH} χαρακτήρες` }, { status: 400 });
    }

    // undefined = leave the admin flag as it is
    const admin: boolean | undefined = typeof body?.admin === 'boolean' ? body.admin : undefined;

    await ensureAccountsTable();
    const column = personColumn(role);
    const existing = await query<{ account_aid: string; is_admin: boolean }>(
      `select account_aid, is_admin from public.user_accounts where ${column} = $1`, [personId]
    );
    const wasAdmin = existing[0]?.is_admin === true;

    if (!callerIsAdmin) {
      if (wasAdmin) return NextResponse.json({ error: 'Μόνο ο admin του συστήματος αλλάζει τον λογαριασμό ενός admin' }, { status: 403 });
      if (admin === true) return NextResponse.json({ error: 'Μόνο ο admin του συστήματος ορίζει admin' }, { status: 403 });
    }
    if (admin === true && role !== 'MANAGER') {
      return NextResponse.json({ error: 'Admin μπορεί να γίνει μόνο διαχειριστής' }, { status: 400 });
    }
    // Never leave the system without an admin
    if (wasAdmin && admin === false) {
      const others = await query('select 1 from public.user_accounts where is_admin and account_aid <> $1', [existing[0].account_aid]);
      if (others.length === 0) return NextResponse.json({ error: 'Πρέπει να υπάρχει τουλάχιστον ένας admin' }, { status: 400 });
    }

    if (existing.length === 0) {
      if (!password) {
        return NextResponse.json({ error: 'Ο νέος λογαριασμός χρειάζεται κωδικό' }, { status: 400 });
      }
      await query(
        `insert into public.user_accounts (email, password_hash, role, ${column}, is_admin) values ($1, $2, $3, $4, $5)`,
        [email, await hashPassword(password), role, personId, admin === true]
      );
    } else if (password) {
      await query(
        `update public.user_accounts set email = $1, password_hash = $2, is_admin = coalesce($4, is_admin) where ${column} = $3`,
        [email, await hashPassword(password), personId, admin ?? null]
      );
    } else {
      await query(
        `update public.user_accounts set email = $1, is_admin = coalesce($3, is_admin) where ${column} = $2`,
        [email, personId, admin ?? null]
      );
    }

    return NextResponse.json({ success: true, created: existing.length === 0 });
  } catch (err: any) {
    if (err?.code === '23505') {
      return NextResponse.json({ error: 'Αυτό το email χρησιμοποιείται ήδη από άλλον λογαριασμό' }, { status: 409 });
    }
    if (err?.code === '23503') {
      return NextResponse.json({ error: 'Το πρόσωπο δεν υπάρχει' }, { status: 400 });
    }
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

// Body: { role, personId } — removes the login account (the owner/manager stays).
export async function DELETE(request: Request) {
  const denied = await requireManager(request);
  if (denied instanceof NextResponse) return denied;
  try {
    const body = await request.json().catch(() => ({}));
    if (!isRole(body?.role) || !isId(body?.personId)) {
      return NextResponse.json({ error: 'Invalid role or personId' }, { status: 400 });
    }
    if (body.role === 'MANAGER' && (await hiddenManagerIds(denied)).includes(body.personId)) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    await ensureAccountsTable();
    const target = await query<{ is_admin: boolean }>(
      `select is_admin from public.user_accounts where ${personColumn(body.role)} = $1`, [body.personId]
    );
    if (target[0]?.is_admin) {
      if (!(await isAdmin(denied))) {
        return NextResponse.json({ error: 'Μόνο ο admin του συστήματος διαγράφει λογαριασμό admin' }, { status: 403 });
      }
      const others = await query(
        `select 1 from public.user_accounts where is_admin and not (${personColumn(body.role)} = $1)`, [body.personId]
      );
      if (others.length === 0) return NextResponse.json({ error: 'Πρέπει να υπάρχει τουλάχιστον ένας admin' }, { status: 400 });
    }
    await query(`delete from public.user_accounts where ${personColumn(body.role)} = $1`, [body.personId]);
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
