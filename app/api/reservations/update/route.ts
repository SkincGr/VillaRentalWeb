import { NextResponse } from 'next/server';
import { updateRows, errorMessage } from '@/lib/db';
import { allowedHouseIds, forbidden, requireSession, reservationOwnership } from '@/lib/access';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  try {
    const body = await request.json();
    const {
      reser_id,
      fee,
      num_of_visitors,
      kids,
      start_date,
      end_date,
      f_platform_id,
      f_house_aid,
      notes,
      comments,
      f_custom_id,
      customer_name,
      f_nationallity_aid,
      advanced_payment,
      payed,
      rank,
      reservation_day
    } = body;

    if (!reser_id) {
      return NextResponse.json({ error: 'Missing reser_id' }, { status: 400 });
    }

    // The reservation must be in one of your houses, and may only move to another of your houses
    const current = await reservationOwnership(Number(reser_id));
    if (!current) {
      return NextResponse.json({ error: 'Reservation not found' }, { status: 404 });
    }
    const houseIds = await allowedHouseIds(session);
    const targetHouseId = Number(f_house_aid) || current.houseId;
    if (current.houseId === null || !houseIds.includes(current.houseId) || targetHouseId === null || !houseIds.includes(targetHouseId)) {
      return forbidden();
    }
    // Customer details can only be edited for the customer of this very reservation
    if (f_custom_id && Number(f_custom_id) !== current.customerId) {
      return NextResponse.json({ error: 'Customer does not belong to this reservation' }, { status: 400 });
    }

    // 1. If customer ID exists, update customer name & nationality
    if (f_custom_id) {
      const custUpdate: Record<string, unknown> = {};
      if (customer_name) custUpdate.name = customer_name.trim();
      if (f_nationallity_aid) custUpdate.f_nationallity_aid = Number(f_nationallity_aid);

      if (Object.keys(custUpdate).length > 0) {
        await updateRows('customers', { custom_id: f_custom_id }, custUpdate);
      }
    }

    // 2. Update reservation fields
    const resUpdateData: Record<string, unknown> = {
      fee: Number(fee || 0),
      num_of_visitors: Number(num_of_visitors || 1),
      kids: Number(kids || 0),
      start_date: start_date ? new Date(start_date).toISOString() : undefined,
      end_date: end_date ? new Date(end_date).toISOString() : undefined,
      f_platform_id: Number(f_platform_id),
      f_house_aid: targetHouseId,
      notes: notes || null,
      comments: comments || null,
      advanced_payment: (advanced_payment !== undefined && advanced_payment !== null) ? Number(advanced_payment) : 0,
      payed: payed !== undefined ? Boolean(payed) : undefined,
      rank: (rank !== undefined && rank !== null && rank !== '') ? Number(rank) : null
    };

    if (reservation_day) {
      resUpdateData.reservation_day = new Date(reservation_day).toISOString();
    }

    const updated = await updateRows('reservations', { reser_id }, resUpdateData);

    return NextResponse.json({ success: true, updated: updated[0] });
  } catch (err) {
    console.error('Error updating reservation:', err);
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
