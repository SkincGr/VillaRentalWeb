import { NextResponse } from 'next/server';
import { query, errorMessage } from '@/lib/db';
import { requireManager } from '@/lib/apiAuth';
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
    const rows = await query(
      `select a.account_aid, a.email, a.role, a.f_owner_aid, a.f_manager_aid
         from public.user_accounts a order by a.account_aid`
    );
    return NextResponse.json({ data: rows });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

// Creates the login account of an owner/manager, or updates it.
// Body: { role, personId, email, password? }; the password is required for a new account,
// and an empty one keeps the current password of an existing account.
export async function POST(request: Request) {
  const denied = await requireManager(request);
  if (denied instanceof NextResponse) return denied;
  try {
    const body = await request.json().catch(() => ({}));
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

    await ensureAccountsTable();
    const column = personColumn(role);
    const existing = await query(`select account_aid from public.user_accounts where ${column} = $1`, [personId]);

    if (existing.length === 0) {
      if (!password) {
        return NextResponse.json({ error: 'Ο νέος λογαριασμός χρειάζεται κωδικό' }, { status: 400 });
      }
      await query(
        `insert into public.user_accounts (email, password_hash, role, ${column}) values ($1, $2, $3, $4)`,
        [email, await hashPassword(password), role, personId]
      );
    } else if (password) {
      await query(
        `update public.user_accounts set email = $1, password_hash = $2 where ${column} = $3`,
        [email, await hashPassword(password), personId]
      );
    } else {
      await query(`update public.user_accounts set email = $1 where ${column} = $2`, [email, personId]);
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
    await ensureAccountsTable();
    await query(`delete from public.user_accounts where ${personColumn(body.role)} = $1`, [body.personId]);
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
