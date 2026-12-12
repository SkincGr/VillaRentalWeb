import { NextResponse } from 'next/server';
import { updateRows, errorMessage } from '@/lib/db';
import { denyUnlessReservationAllowed } from '@/lib/access';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const denied = await denyUnlessReservationAllowed(request, body?.reser_id);
    if (denied) return denied;
    const { reser_id, canceled } = body;

    if (reser_id === undefined || canceled === undefined) {
      return NextResponse.json({ error: 'Missing reser_id or canceled parameter' }, { status: 400 });
    }

    const updated = await updateRows('reservations', { reser_id }, { canceled: Boolean(canceled) });

    return NextResponse.json({ success: true, updated: updated[0] });
  } catch (err) {
    console.error('Error updating reservation cancel status:', err);
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
