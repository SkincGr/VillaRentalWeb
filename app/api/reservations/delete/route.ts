import { NextResponse } from 'next/server';
import { deleteRows, errorMessage } from '@/lib/db';
import { denyUnlessReservationAllowed } from '@/lib/access';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const denied = await denyUnlessReservationAllowed(request, body?.reser_id);
    if (denied) return denied;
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
