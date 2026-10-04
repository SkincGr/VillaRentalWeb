import { NextResponse } from 'next/server';
import { deleteRows, errorMessage } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { expenses_aid } = body;

    if (!expenses_aid) {
      return NextResponse.json({ error: 'Missing expenses_aid' }, { status: 400 });
    }

    await deleteRows('expenses', { expenses_aid });

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
