// Client-side helper for the /api/master/[table] endpoints (master-data CRUD).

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

export const masterApi = {
  list: <T = any>(table: string) => call<T[]>('GET', table),
  insert: <T = any>(table: string, data: Record<string, unknown>) => call<T>('POST', table, { data }),
  update: <T = any>(table: string, where: Record<string, unknown>, data: Record<string, unknown>) =>
    call<T[]>('PATCH', table, { where, data }),
};
