import { NextResponse } from 'next/server';
import { query, errorMessage } from '@/lib/db';
import { requireSession } from '@/lib/access';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// The messages a user composed on the Messages page (HTML body), kept per user
let tableReady: Promise<unknown> | null = null;
function ensureTable() {
  tableReady ??= query(`
    create table if not exists public.message_templates (
      template_id bigserial primary key,
      user_email text not null,
      title text not null,
      subject text not null default '',
      body text not null default '',
      updated_at timestamptz not null default now()
    )`).catch(err => {
    tableReady = null;
    throw err;
  });
  return tableReady;
}

const MAX_TITLE = 120;
const MAX_SUBJECT = 300;
const MAX_BODY = 200_000;

function readFields(body: any): { title: string; subject: string; text: string } | NextResponse {
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const subject = typeof body?.subject === 'string' ? body.subject.trim() : '';
  const text = typeof body?.body === 'string' ? body.body : '';
  if (!title) return NextResponse.json({ error: 'Δώσε τίτλο στο μήνυμα' }, { status: 400 });
  if (title.length > MAX_TITLE || subject.length > MAX_SUBJECT || text.length > MAX_BODY) {
    return NextResponse.json({ error: 'Το μήνυμα είναι πολύ μεγάλο' }, { status: 400 });
  }
  return { title, subject, text };
}

/** GET - the messages of the logged-in user */
export async function GET(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  try {
    await ensureTable();
    const templates = await query(
      'select template_id::int as id, title, subject, body from public.message_templates where user_email = $1 order by lower(title), template_id',
      [session.email]
    );
    return NextResponse.json({ templates });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

/** POST { title, subject, body } - a new message */
export async function POST(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  try {
    const fields = readFields(await request.json().catch(() => ({})));
    if (fields instanceof NextResponse) return fields;
    await ensureTable();
    const [row] = await query(
      `insert into public.message_templates (user_email, title, subject, body) values ($1, $2, $3, $4)
       returning template_id::int as id, title, subject, body`,
      [session.email, fields.title, fields.subject, fields.text]
    );
    return NextResponse.json({ template: row });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

/** PUT { id, title, subject, body } - changes one of the user's messages */
export async function PUT(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  try {
    const payload = await request.json().catch(() => ({}));
    const id = Number(payload?.id);
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    const fields = readFields(payload);
    if (fields instanceof NextResponse) return fields;
    await ensureTable();
    const rows = await query(
      `update public.message_templates set title = $3, subject = $4, body = $5, updated_at = now()
        where template_id = $1 and user_email = $2
        returning template_id::int as id, title, subject, body`,
      [id, session.email, fields.title, fields.subject, fields.text]
    );
    if (rows.length === 0) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json({ template: rows[0] });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

/** DELETE ?id= - removes one of the user's messages */
export async function DELETE(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  try {
    const id = Number(new URL(request.url).searchParams.get('id'));
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    await ensureTable();
    const rows = await query('delete from public.message_templates where template_id = $1 and user_email = $2 returning template_id', [id, session.email]);
    if (rows.length === 0) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
