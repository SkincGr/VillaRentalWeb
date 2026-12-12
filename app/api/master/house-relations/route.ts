import { NextResponse } from 'next/server';
import { withTransaction, errorMessage } from '@/lib/db';
import { requireManager } from '@/lib/apiAuth';
import { allowedHouseIds } from '@/lib/access';

export const dynamic = 'force-dynamic';

const isId = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;

// Replaces, in one transaction, who owns a house (with their share) and who manages it.
// Body: { houseId, owners: [{ ownerId, part }], managerIds: [] }
export async function PUT(request: Request) {
  const manager = await requireManager(request);
  if (manager instanceof NextResponse) return manager;
  try {
    const body = await request.json();
    const houseId = body?.houseId;
    const owners: { ownerId: number; part: number }[] = Array.isArray(body?.owners) ? body.owners : [];
    const managerIds: number[] = Array.isArray(body?.managerIds) ? body.managerIds : [];

    if (!isId(houseId)) {
      return NextResponse.json({ error: 'Invalid houseId' }, { status: 400 });
    }
    if (!owners.every(o => isId(o?.ownerId) && typeof o?.part === 'number' && o.part > 0 && o.part <= 100)) {
      return NextResponse.json({ error: 'Κάθε ιδιοκτήτης χρειάζεται ποσοστό από 0 έως 100' }, { status: 400 });
    }
    if (new Set(owners.map(o => o.ownerId)).size !== owners.length) {
      return NextResponse.json({ error: 'Ο ίδιος ιδιοκτήτης υπάρχει δύο φορές' }, { status: 400 });
    }
    const total = owners.reduce((s, o) => s + o.part, 0);
    if (owners.length > 0 && Math.abs(total - 100) > 0.005) {
      return NextResponse.json({ error: `Τα ποσοστά ιδιοκτησίας πρέπει να δίνουν 100% (τώρα ${total}%)` }, { status: 400 });
    }
    if (!managerIds.every(isId) || new Set(managerIds).size !== managerIds.length) {
      return NextResponse.json({ error: 'Invalid managerIds' }, { status: 400 });
    }

    // Managers arrange the people of their own houses only
    if (!(await allowedHouseIds(manager)).includes(houseId)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await withTransaction(async run => {
      await run('delete from public.house_owners where f_house_aid = $1', [houseId]);
      for (const o of owners) {
        await run(
          'insert into public.house_owners (f_owner_aid, f_house_aid, house_part) values ($1, $2, $3)',
          [o.ownerId, houseId, o.part]
        );
      }
      await run('delete from public.manager_to_house where f_house_aid = $1', [houseId]);
      for (const managerId of managerIds) {
        await run(
          'insert into public.manager_to_house (f_manager_aid, f_house_aid) values ($1, $2)',
          [managerId, houseId]
        );
      }
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
