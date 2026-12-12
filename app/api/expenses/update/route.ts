import { NextResponse } from 'next/server';
import { query, updateRows, EXPENSE_WITH_CATEGORY, errorMessage } from '@/lib/db';
import { allowedHouseIds, expenseHouse, forbidden, requireSession } from '@/lib/access';
import { ensureExpensesHouseColumn } from '@/lib/schema';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  try {
    const body = await request.json();
    const { expenses_aid, f_expcategory_aid, f_house_aid, dateis, expense, comments } = body;

    if (!expenses_aid) {
      return NextResponse.json({ error: 'Missing expenses_aid' }, { status: 400 });
    }

    // The expense must be in one of your houses, and may only move to another of your houses
    await ensureExpensesHouseColumn();
    const current = await expenseHouse(Number(expenses_aid));
    if (!current) {
      return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
    }
    const houseIds = await allowedHouseIds(session);
    const targetHouseId = f_house_aid ? Number(f_house_aid) : current.houseId;
    if (current.houseId === null || !houseIds.includes(current.houseId) || targetHouseId === null || !houseIds.includes(targetHouseId)) {
      return forbidden();
    }

    const updated = await updateRows('expenses', { expenses_aid }, {
      f_expcategory_aid: f_expcategory_aid ? Number(f_expcategory_aid) : null,
      f_house_aid: targetHouseId,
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
