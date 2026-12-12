// Signed session cookie. The server puts it in an HttpOnly cookie at login, so the browser
// can neither read nor forge it. Uses only Web Crypto, so it also runs in the Edge middleware.
//
// Token = base64url(JSON payload) + "." + base64url(HMAC-SHA256(payload, SESSION_SECRET))

export const SESSION_COOKIE = 'vr_auth';
export const SESSION_TTL_SECONDS = 12 * 60 * 60;

export type SessionRole = 'OWNER' | 'MANAGER';

export interface SessionPayload {
  role: SessionRole;
  ownerId?: number;
  managerId?: number;
  email: string;
  exp: number; // seconds since epoch
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/** The secret is required: without it nobody can log in and no session is accepted. */
function getSecret(): string | null {
  const secret = process.env.SESSION_SECRET;
  return secret && secret.length >= 32 ? secret : null;
}

export function sessionSecretConfigured(): boolean {
  return getSecret() !== null;
}

async function hmacKey(usage: 'sign' | 'verify'): Promise<CryptoKey | null> {
  const secret = getSecret();
  if (!secret) return null;
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}

export async function createSessionToken(
  data: Omit<SessionPayload, 'exp'>,
  ttlSeconds = SESSION_TTL_SECONDS
): Promise<string> {
  const key = await hmacKey('sign');
  if (!key) throw new Error('SESSION_SECRET is not set (needs at least 32 characters)');
  const payload: SessionPayload = { ...data, exp: Math.floor(Date.now() / 1000) + ttlSeconds };
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(body)));
  return `${body}.${toBase64Url(signature)}`;
}

/** Returns the payload of a genuine, unexpired token; null for anything else. */
export async function verifySessionToken(token: string | undefined | null): Promise<SessionPayload | null> {
  if (!token) return null;
  const [body, signature, extra] = token.split('.');
  if (!body || !signature || extra !== undefined) return null;

  const key = await hmacKey('verify');
  const signatureBytes = fromBase64Url(signature);
  if (!key || !signatureBytes) return null;
  const genuine = await crypto.subtle.verify('HMAC', key, signatureBytes, encoder.encode(body));
  if (!genuine) return null;

  const bytes = fromBase64Url(body);
  if (!bytes) return null;
  try {
    const payload = JSON.parse(decoder.decode(bytes)) as SessionPayload;
    if (payload.role !== 'OWNER' && payload.role !== 'MANAGER') return null;
    if (typeof payload.email !== 'string' || typeof payload.exp !== 'number') return null;
    if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
    if (payload.role === 'OWNER' ? !Number.isInteger(payload.ownerId) : !Number.isInteger(payload.managerId)) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Reads the session of an incoming request (Request or NextRequest). */
export async function readSession(request: Request): Promise<SessionPayload | null> {
  const header = request.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === SESSION_COOKIE) {
      return verifySessionToken(decodeURIComponent(part.slice(index + 1).trim()));
    }
  }
  return null;
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};
