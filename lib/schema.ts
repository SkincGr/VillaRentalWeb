// Server-only: makes sure the database has the columns the code relies on.
// Cheap (one lookup per server start) and additive, so it is safe on any copy of the database.
import { query } from './db';

let expensesReady: Promise<unknown> | null = null;
let estimatedCostReady: Promise<unknown> | null = null;
let expenseReservationReady: Promise<unknown> | null = null;

/** An expense can belong to one rental (reservation); empty = a general expense. Additive. */
export function ensureExpenseReservationColumn() {
  expenseReservationReady ??= (async () => {
    await ensureExpensesHouseColumn();
    await query(`alter table public.expenses
      add column if not exists f_reser_id bigint references public.reservations(reser_id) on update cascade on delete set null`);
  })().catch(err => {
    expenseReservationReady = null;
    throw err;
  });
  return expenseReservationReady;
}

/** Every reservation has an estimated cost and a commission discount (€). Additive: existing rows get 0. */
export function ensureReservationEstimatedCostColumn() {
  estimatedCostReady ??= (async () => {
    const found = await query(
      `select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'reservations' and column_name in ('estimated_cost', 'commis_discount')`
    );
    if (found.length < 2) {
      await query(`alter table public.reservations
        add column if not exists estimated_cost numeric(12,2) not null default 0,
        add column if not exists commis_discount numeric(12,2) not null default 0`);
    }
  })().catch(err => {
    estimatedCostReady = null;
    throw err;
  });
  return estimatedCostReady;
}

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
