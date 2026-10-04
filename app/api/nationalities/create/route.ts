import { NextResponse } from 'next/server';
import { insertRow, errorMessage } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { nationality } = body;

    if (!nationality || !nationality.trim()) {
      return NextResponse.json({ error: 'Nationality name is required' }, { status: 400 });
    }

    const created = await insertRow('nationality', { nationality: nationality.trim() });

    return NextResponse.json({ success: true, nationality: created });
  } catch (err) {
    console.error('Error creating nationality:', err);
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
