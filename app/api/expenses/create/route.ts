import { NextResponse } from 'next/server';
import { query, insertRow, EXPENSE_WITH_CATEGORY, errorMessage } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { f_expcategory_aid, dateis, expense, comments } = body;

    if (!dateis || expense === undefined) {
      return NextResponse.json({ error: 'Missing required fields: dateis, expense' }, { status: 400 });
    }

    const created = await insertRow('expenses', {
      f_expcategory_aid: f_expcategory_aid ? Number(f_expcategory_aid) : null,
      dateis,
      expense: Number(expense),
      comments: comments || null,
    });

    const rows = await query<{ row: any }>(
      `select ${EXPENSE_WITH_CATEGORY} as row from public.expenses e where e.expenses_aid = $1`,
      [created.expenses_aid]
    );

    return NextResponse.json({ success: true, expense: rows[0]?.row });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
