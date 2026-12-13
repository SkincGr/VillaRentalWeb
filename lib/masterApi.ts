// Client-side helper for the /api/master/[table] endpoints (master-data CRUD).
import type { UserAccount } from './models';

async function call<T>(method: string, table: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/master/${table}`, {
    method,
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error || `Request failed (${res.status})`);
  }
  return json.data as T;
}

/** Replaces the owners (with their share, in %) and managers of one house. */
async function setHouseRelations(
  houseId: number,
  owners: { ownerId: number; part: number }[],
  managerIds: number[]
) {
  const res = await fetch('/api/master/house-relations', {
    method: 'PUT',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ houseId, owners, managerIds }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || `Request failed (${res.status})`);
}

export type AccountRole = 'OWNER' | 'MANAGER';

async function accountCall(method: string, body?: unknown) {
  const res = await fetch('/api/master/accounts', {
    method,
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || `Request failed (${res.status})`);
  return json;
}

/** Login accounts of owners and managers (the password hash never reaches the browser). */
export const accountsApi = {
  list: async (): Promise<UserAccount[]> => (await accountCall('GET')).data,
  /** Creates the account, or updates it; an empty password keeps the current one. */
  // `admin` (system admin flag) is sent only by the admin; leave it out to keep the current value
  save: (role: AccountRole, personId: number, email: string, password: string, admin?: boolean) =>
    accountCall('POST', { role, personId, email, password, ...(admin === undefined ? {} : { admin }) }),
  remove: (role: AccountRole, personId: number) => accountCall('DELETE', { role, personId }),
};

export const masterApi = {
  setHouseRelations,
  list: <T = any>(table: string) => call<T[]>('GET', table),
  insert: <T = any>(table: string, data: Record<string, unknown>) => call<T>('POST', table, { data }),
  update: <T = any>(table: string, where: Record<string, unknown>, data: Record<string, unknown>) =>
    call<T[]>('PATCH', table, { where, data }),
  /** Only managers can be removed (the server refuses every other table). */
  remove: (table: string, where: Record<string, unknown>) => call<unknown>('DELETE', table, { where }),
};
