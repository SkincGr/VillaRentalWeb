import { NextResponse } from 'next/server';
import { insertRow, errorMessage } from '@/lib/db';

export const dynamic = 'force-dynamic';

// CREATE category
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { expcategory } = body;

    if (!expcategory?.trim()) {
      return NextResponse.json({ error: 'Missing category name' }, { status: 400 });
    }

    const category = await insertRow('expcategory', { expcategory: expcategory.trim() });

    return NextResponse.json({ success: true, category });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
