import { NextResponse } from 'next/server';
import { query, errorMessage } from '@/lib/db';
import { ensureAccountsTable, hashPassword, normalizeEmail, verifyPassword } from '@/lib/accounts';
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  createSessionToken,
  sessionCookieOptions,
  sessionSecretConfigured,
} from '@/lib/session';

export const dynamic = 'force-dynamic';

// Too many wrong passwords for the same email lock it for a while.
// (In-memory: it is per server instance, so it only slows down guessing.)
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;
const MAX_TRACKED = 1000;
const failures = new Map<string, { count: number; first: number }>();

function isLocked(email: string): boolean {
  const entry = failures.get(email);
  if (!entry) return false;
  if (Date.now() - entry.first > LOCK_MS) {
    failures.delete(email);
    return false;
  }
  return entry.count >= MAX_FAILURES;
}

function recordFailure(email: string) {
  if (failures.size >= MAX_TRACKED) failures.clear();
  const entry = failures.get(email);
  if (!entry || Date.now() - entry.first > LOCK_MS) {
    failures.set(email, { count: 1, first: Date.now() });
  } else {
    entry.count += 1;
  }
}

// Verified against when the email is unknown, so the response time does not reveal which emails exist.
let dummyHash: Promise<string> | null = null;

// POST { email, password }
// 200 { role, ownerId | managerId, name, email } and the signed session cookie
// 401 { error }  wrong email or password (the same answer for both)
// 429 { error }  too many attempts
export async function POST(request: Request) {
  try {
    if (!sessionSecretConfigured()) {
      return NextResponse.json({ error: 'Ο server δεν έχει ρυθμιστεί (λείπει το SESSION_SECRET).' }, { status: 500 });
    }

    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(body?.email);
    const password = typeof body?.password === 'string' ? body.password.trim() : '';
    if (!email || !password) {
      return NextResponse.json({ error: 'Παρακαλώ συμπληρώστε email και κωδικό πρόσβασης' }, { status: 400 });
    }
    if (isLocked(email)) {
      return NextResponse.json({ error: 'Πολλές αποτυχημένες προσπάθειες. Δοκιμάστε ξανά σε λίγα λεπτά.' }, { status: 429 });
    }

    await ensureAccountsTable();
    const rows = await query<{
      password_hash: string; role: 'OWNER' | 'MANAGER'; f_owner_aid: string | null; f_manager_aid: string | null; person_name: string | null; is_admin: boolean;
    }>(
      `select a.password_hash, a.role, a.f_owner_aid, a.f_manager_aid, a.is_admin,
              coalesce(o.name, m.name) as person_name
         from public.user_accounts a
         left join public.owners o on o.owner_aid = a.f_owner_aid
         left join public.managers m on m.manager_aid = a.f_manager_aid
        where lower(a.email) = $1`,
      [email]
    );
    const account = rows[0];

    dummyHash ??= hashPassword('not-a-real-password');
    const valid = await verifyPassword(password, account ? account.password_hash : await dummyHash);
    if (!account || !valid) {
      recordFailure(email);
      return NextResponse.json({ error: 'Λάθος email ή κωδικός πρόσβασης' }, { status: 401 });
    }

    failures.delete(email);
    const ownerId = account.f_owner_aid === null ? undefined : Number(account.f_owner_aid);
    const managerId = account.f_manager_aid === null ? undefined : Number(account.f_manager_aid);

    const response = NextResponse.json({
      role: account.role,
      ownerId,
      managerId,
      admin: account.is_admin === true,
      name: account.person_name?.trim() || undefined,
      email,
    });
    response.cookies.set(SESSION_COOKIE, await createSessionToken({ role: account.role, ownerId, managerId, email }), {
      ...sessionCookieOptions,
      maxAge: SESSION_TTL_SECONDS,
    });
    return response;
  } catch (err) {
    console.error('Login error:', err);
    const code = (err as { code?: string })?.code;
    const offline = code === 'ENOTFOUND' || code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || code === 'ECONNRESET' || code === 'EAI_AGAIN';
    return NextResponse.json(
      { error: offline ? 'Δεν υπάρχει σύνδεση με τη βάση δεδομένων (έλεγξε το internet) και δοκίμασε ξανά.' : errorMessage(err) },
      { status: 500 }
    );
  }
}
