import { NextResponse } from 'next/server';
import { query, updateRows, EXPENSE_WITH_CATEGORY, errorMessage } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { expenses_aid, f_expcategory_aid, dateis, expense, comments } = body;

    if (!expenses_aid) {
      return NextResponse.json({ error: 'Missing expenses_aid' }, { status: 400 });
    }

    const updated = await updateRows('expenses', { expenses_aid }, {
      f_expcategory_aid: f_expcategory_aid ? Number(f_expcategory_aid) : null,
      dateis,
      expense: Number(expense),
      comments: comments || null,
    });

    if (updated.length === 0) {
      return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
    }

    const rows = await query<{ row: any }>(
      `select ${EXPENSE_WITH_CATEGORY} as row from public.expenses e where e.expenses_aid = $1`,
      [expenses_aid]
    );

    return NextResponse.json({ success: true, expense: rows[0]?.row });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
