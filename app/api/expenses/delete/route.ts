import { NextResponse } from 'next/server';
import { deleteRows, errorMessage } from '@/lib/db';
import { denyUnlessExpenseAllowed } from '@/lib/access';
import { ensureExpensesHouseColumn } from '@/lib/schema';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { expenses_aid } = body;

    if (!expenses_aid) {
      return NextResponse.json({ error: 'Missing expenses_aid' }, { status: 400 });
    }

    await ensureExpensesHouseColumn();
    const denied = await denyUnlessExpenseAllowed(request, expenses_aid);
    if (denied) return denied;

    await deleteRows('expenses', { expenses_aid });

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
