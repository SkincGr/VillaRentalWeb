import { NextResponse } from 'next/server';
import { insertRow, errorMessage } from '@/lib/db';
import { ensureReservationEstimatedCostColumn } from '@/lib/schema';
import { allowedHouseIds, customerInScope, forbidden, requireSession } from '@/lib/access';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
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
      estimated_cost,
      commis_discount,
      rank,
      reservation_day
    } = body;

    if (!f_custom_id) {
      return NextResponse.json({ error: 'Customer is required' }, { status: 400 });
    }
    if (!start_date || !end_date) {
      return NextResponse.json({ error: 'Start and end dates are required' }, { status: 400 });
    }

    // Only into one of your own houses, and only for a customer you may see
    const houseIds = await allowedHouseIds(session);
    const houseId = Number(f_house_aid);
    if (!Number.isInteger(houseId)) {
      return NextResponse.json({ error: 'House is required' }, { status: 400 });
    }
    if (!houseIds.includes(houseId) || !(await customerInScope(Number(f_custom_id), houseIds))) {
      return forbidden();
    }

    await ensureReservationEstimatedCostColumn();
    const reservation = await insertRow('reservations', {
      fee: Number(fee || 0),
      num_of_visitors: Number(num_of_visitors || 1),
      kids: Number(kids || 0),
      start_date: new Date(start_date).toISOString(),
      end_date: new Date(end_date).toISOString(),
      f_platform_id: Number(f_platform_id || 1),
      f_house_aid: houseId,
      f_custom_id: Number(f_custom_id),
      notes: notes || null,
      comments: comments || null,
      advanced_payment: Number(advanced_payment || 0),
      estimated_cost: Math.max(0, Number(estimated_cost || 0)) || 0,
      commis_discount: Math.max(0, Number(commis_discount || 0)) || 0,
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
