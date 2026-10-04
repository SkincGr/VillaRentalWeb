import { NextResponse } from 'next/server';
import { query, EXPENSE_WITH_CATEGORY, errorMessage } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    const [expenses, categories] = await Promise.all([
      query(`select ${EXPENSE_WITH_CATEGORY} as row from public.expenses e order by e.dateis desc, e.expenses_aid desc`)
        .then(r => r.map(x => x.row)),
      query('select to_jsonb(c) as row from public.expcategory c order by c.expcategory collate "und-x-icu" asc, c.expcategory_aid')
        .then(r => r.map(x => x.row)),
    ]);

    return NextResponse.json({ expenses, categories }, {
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
