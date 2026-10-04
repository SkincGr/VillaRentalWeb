import { NextResponse } from 'next/server';
import { query, insertRow, CUSTOMER_WITH_NATIONALITY, errorMessage } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { name, email, phone, f_nationallity_aid } = body;

    if (!name || !name.trim()) {
      return NextResponse.json({ error: 'Customer name is required' }, { status: 400 });
    }

    const created = await insertRow('customers', {
      name: name.trim(),
      email: email ? email.trim() : null,
      phone: phone ? phone.trim() : null,
      f_nationallity_aid: f_nationallity_aid ? Number(f_nationallity_aid) : null
    });

    const rows = await query<{ row: any }>(
      `select ${CUSTOMER_WITH_NATIONALITY} as row from public.customers c where c.custom_id = $1`,
      [created.custom_id]
    );

    return NextResponse.json({ success: true, customer: rows[0]?.row });
  } catch (err) {
    console.error('Error creating customer:', err);
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
