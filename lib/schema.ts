// Server-only: makes sure the database has the columns the code relies on.
// Cheap (one lookup per server start) and additive, so it is safe on any copy of the database.
import { query } from './db';

let expensesReady: Promise<unknown> | null = null;

/** Expenses belong to a house (see scripts/add-expenses-house.sql, which also assigns the old ones). */
export function ensureExpensesHouseColumn() {
  expensesReady ??= (async () => {
    const found = await query(
      `select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'expenses' and column_name = 'f_house_aid'`
    );
    if (found.length === 0) {
      await query(`
        alter table public.expenses
          add column if not exists f_house_aid bigint references public.houses(house_aid) on update cascade on delete set null;
        create index if not exists expenses_f_house_aid_idx on public.expenses (f_house_aid)`);
    }
  })().catch(err => {
    expensesReady = null;
    throw err;
  });
  return expensesReady;
}
