import { NextResponse } from 'next/server';
import { query, errorMessage } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Named settings of the electricity bill calculator
let tableReady: Promise<unknown> | null = null;
function ensureTable() {
  tableReady ??= query(`
    create table if not exists public.electricity_profiles (
      name text primary key,
      settings jsonb not null,
      updated_at timestamptz not null default now()
    )`).catch(err => {
      tableReady = null;
      throw err;
    });
  return tableReady;
}

function cleanName(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 60) : '';
}

/** Keeps only short string values, as typed in the form. */
function cleanValues(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
      .slice(0, 60)
      .map(([k, v]) => [k.slice(0, 40), v.slice(0, 20)])
  );
}

export async function GET() {
  try {
    await ensureTable();
    const profiles = await query(
      'select name, settings from public.electricity_profiles order by name collate "und-x-icu"'
    );
    return NextResponse.json({ profiles });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

// Creates the profile, or replaces the one with the same name
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const name = cleanName(body?.name);
    if (!name) {
      return NextResponse.json({ error: 'Missing required field: name' }, { status: 400 });
    }
    const settings = { first: cleanValues(body?.settings?.first), second: cleanValues(body?.settings?.second) };

    await ensureTable();
    await query(
      `insert into public.electricity_profiles (name, settings) values ($1, $2)
       on conflict (name) do update set settings = excluded.settings, updated_at = now()`,
      [name, JSON.stringify(settings)]
    );
    return NextResponse.json({ success: true, profile: { name, settings } });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const body = await request.json();
    const name = cleanName(body?.name);
    if (!name) {
      return NextResponse.json({ error: 'Missing required field: name' }, { status: 400 });
    }
    await ensureTable();
    await query('delete from public.electricity_profiles where name = $1', [name]);
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
