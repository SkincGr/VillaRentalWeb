// Rules shared by the Edge middleware and the API routes (plain data, no Node imports).

// Master tables that only managers may change; everybody logged in may read them
// (what a user gets back is still limited to their own houses, see lib/access.ts).
export const MANAGER_ONLY_WRITE_TABLES = ['owners', 'managers', 'platforms', 'houses', 'house_to_periods'];

/** True when the request is reserved for managers. */
export function managersOnly(pathname: string, method: string): boolean {
  if (pathname === '/api/master/accounts' || pathname === '/api/master/house-relations') return true;
  const table = pathname.match(/^\/api\/master\/([^/]+)$/)?.[1];
  return !!table && method !== 'GET' && MANAGER_ONLY_WRITE_TABLES.includes(table);
}
