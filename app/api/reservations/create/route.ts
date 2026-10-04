import { NextResponse } from 'next/server';
import { insertRow, errorMessage } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      fee,
      num_of_visitors,
      kids,
      start_date,
      end_date,
      f_platform_id,
      f_house_aid,
      f_custom_id,
      notes,
      comments,
      advanced_payment,
      rank,
      reservation_day
    } = body;

    if (!f_custom_id) {
      return NextResponse.json({ error: 'Customer is required' }, { status: 400 });
    }
    if (!start_date || !end_date) {
      return NextResponse.json({ error: 'Start and end dates are required' }, { status: 400 });
    }

    const reservation = await insertRow('reservations', {
      fee: Number(fee || 0),
      num_of_visitors: Number(num_of_visitors || 1),
      kids: Number(kids || 0),
      start_date: new Date(start_date).toISOString(),
      end_date: new Date(end_date).toISOString(),
      f_platform_id: Number(f_platform_id || 1),
      f_house_aid: Number(f_house_aid || 1),
      f_custom_id: Number(f_custom_id),
      notes: notes || null,
      comments: comments || null,
      advanced_payment: Number(advanced_payment || 0),
      rank: (rank !== undefined && rank !== null && rank !== '') ? Number(rank) : null,
      canceled: false,
      reservation_day: reservation_day ? new Date(reservation_day).toISOString() : new Date().toISOString()
    });

    return NextResponse.json({ success: true, reservation });
  } catch (err) {
    console.error('Error creating reservation:', err);
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
