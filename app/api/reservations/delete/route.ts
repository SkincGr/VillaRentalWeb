import { NextResponse } from 'next/server';
import { deleteRows, errorMessage } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { reser_id } = body;

    if (!reser_id) {
      return NextResponse.json({ error: 'Missing reser_id' }, { status: 400 });
    }

    await deleteRows('reservations', { reser_id });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Error deleting reservation:', err);
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
