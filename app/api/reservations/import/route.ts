import { NextResponse } from 'next/server';
import { query, withTransaction, errorMessage } from '@/lib/db';
import { allowedHouseIds } from '@/lib/access';
import { requireManager } from '@/lib/apiAuth';
import { importReservations } from '@/lib/reservationImport';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 5 * 1024 * 1024;

// POST multipart/form-data: file (.xlsx), apply ("1" to write; otherwise only a check)
// Managers only, and only into their own houses. Answers with the per-row report (see lib/reservationImport).
export async function POST(request: Request) {
  const session = await requireManager(request);
  if (session instanceof NextResponse) return session;
  try {
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: 'Διάλεξε ένα αρχείο Excel (.xlsx)' }, { status: 400 });
    }
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      return NextResponse.json({ error: 'Το αρχείο πρέπει να είναι .xlsx' }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: 'Το αρχείο είναι πολύ μεγάλο (έως 5 MB)' }, { status: 400 });
    }

    const result = await importReservations(Buffer.from(await file.arrayBuffer()), {
      apply: form.get('apply') === '1',
      houseIds: await allowedHouseIds(session),
      query: (text, params) => query(text, params as any[]),
      transaction: work => withTransaction(run => work((text, params) => run(text, params as any[]))),
    });
    return NextResponse.json(result);
  } catch (err) {
    // Unreadable files and header problems come back as a message the user can act on
    const message = errorMessage(err);
    const unreadable = /zip|central directory|corrupt/i.test(message);
    return NextResponse.json({ error: unreadable ? 'Το αρχείο δεν είναι έγκυρο Excel (.xlsx)' : message }, { status: 400 });
  }
}
