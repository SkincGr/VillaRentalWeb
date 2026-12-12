import { Pool } from 'pg';

// Server-only Postgres access (Neon). Never import this file from a client component.
const globalForPg = globalThis as unknown as { __vrPgPool?: Pool };

function getPool(): Pool {
  if (!globalForPg.__vrPgPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL is not set');
    }
    globalForPg.__vrPgPool = new Pool({ connectionString, max: 5 });
  }
  return globalForPg.__vrPgPool;
}

export async function query<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const result = await getPool().query(text, params as any[]);
  return result.rows as T[];
}

/** Runs `work` in one transaction: commits when it resolves, rolls back when it throws. */
export async function withTransaction<T>(work: (run: (text: string, params?: unknown[]) => Promise<any[]>) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('begin');
    const result = await work(async (text, params = []) => (await client.query(text, params as any[])).rows);
    await client.query('commit');
    return result;
  } catch (err) {
    await client.query('rollback').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

function ident(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) {
    throw new Error(`Invalid identifier: ${name}`);
  }
  return `"${name}"`;
}

// Inserts one row and returns it as JSON (same shape PostgREST returned).
export async function insertRow(table: string, data: Record<string, unknown>) {
  const entries = Object.entries(data).filter(([, v]) => v !== undefined);
  const cols = entries.map(([k]) => ident(k)).join(', ');
  const placeholders = entries.map((_, i) => `$${i + 1}`).join(', ');
  const sql = entries.length
    ? `insert into public.${ident(table)} (${cols}) values (${placeholders}) returning to_jsonb(${ident(table)}.*) as row`
    : `insert into public.${ident(table)} default values returning to_jsonb(${ident(table)}.*) as row`;
  const rows = await query<{ row: any }>(sql, entries.map(([, v]) => v));
  return rows[0]?.row;
}

// Updates rows matching all `where` columns; undefined values in `data` are skipped.
export async function updateRows(
  table: string,
  where: Record<string, unknown>,
  data: Record<string, unknown>
) {
  const sets = Object.entries(data).filter(([, v]) => v !== undefined);
  const conds = Object.entries(where);
  if (sets.length === 0 || conds.length === 0) {
    throw new Error('updateRows requires data and a where clause');
  }
  const setSql = sets.map(([k], i) => `${ident(k)} = $${i + 1}`).join(', ');
  const whereSql = conds.map(([k], i) => `${ident(k)} = $${sets.length + i + 1}`).join(' and ');
  const sql = `update public.${ident(table)} set ${setSql} where ${whereSql} returning to_jsonb(${ident(table)}.*) as row`;
  const rows = await query<{ row: any }>(sql, [...sets.map(([, v]) => v), ...conds.map(([, v]) => v)]);
  return rows.map(r => r.row);
}

export async function deleteRows(table: string, where: Record<string, unknown>) {
  const conds = Object.entries(where);
  if (conds.length === 0) throw new Error('deleteRows requires a where clause');
  const whereSql = conds.map(([k], i) => `${ident(k)} = $${i + 1}`).join(' and ');
  await query(`delete from public.${ident(table)} where ${whereSql}`, conds.map(([, v]) => v));
}

// JSON fragments that reproduce the nested objects PostgREST embeds produced.
export const CUSTOMER_WITH_NATIONALITY = `
  to_jsonb(c) || jsonb_build_object('nationality',
    (select to_jsonb(n) from public.nationality n where n.nationality_aid = c.f_nationallity_aid))`;

export const RESERVATION_WITH_RELATIONS = `
  to_jsonb(r) || jsonb_build_object(
    'customers', (select ${CUSTOMER_WITH_NATIONALITY} from public.customers c where c.custom_id = r.f_custom_id),
    'platforms', (select to_jsonb(p) from public.platforms p where p.platform_id = r.f_platform_id),
    'houses', (select to_jsonb(h) from public.houses h where h.house_aid = r.f_house_aid)
  )`;

export const EXPENSE_WITH_CATEGORY = `
  to_jsonb(e) || jsonb_build_object('expcategory',
    (select jsonb_build_object('expcategory_aid', ec.expcategory_aid, 'expcategory', ec.expcategory)
     from public.expcategory ec where ec.expcategory_aid = e.f_expcategory_aid))`;

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Internal Server Error';
}
