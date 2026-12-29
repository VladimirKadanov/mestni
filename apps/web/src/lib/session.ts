import 'server-only';
import { cookies } from 'next/headers';
import { siteUrl } from './env';

/**
 * The API's session token, in a cookie page scripts can't read. SameSite=Lax
 * keeps other sites from sending it with a form or a fetch.
 */
export const SESSION_COOKIE = 'mestni_session';
/** The address a sign-in code was sent to, and where to go afterwards. */
const SIGN_IN_COOKIE = 'mestni_signin';

// By the site's address, not NODE_ENV: Safari drops Secure cookies on http://localhost.
const options = () => ({ httpOnly: true, sameSite: 'lax', path: '/', secure: siteUrl().startsWith('https:') }) as const;

export async function setSession(token: string, expiresAt: string): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, { ...options(), expires: new Date(expiresAt) });
  jar.delete(SIGN_IN_COOKIE);
}

export async function clearSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

export interface PendingSignIn {
  email: string;
  next: string;
  /** When the code was sent, in milliseconds. */
  sentAt: number;
}

/** The API sends an address one code a minute (RESEND_AFTER_SEC in apps/api). */
export const justSent = (p: PendingSignIn) => Date.now() - p.sentAt < 60_000;

export async function setPendingSignIn(p: PendingSignIn): Promise<void> {
  (await cookies()).set(SIGN_IN_COOKIE, JSON.stringify(p), { ...options(), maxAge: 15 * 60 });
}

export async function getPendingSignIn(): Promise<PendingSignIn | null> {
  const raw = (await cookies()).get(SIGN_IN_COOKIE)?.value;
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<PendingSignIn>;
    return typeof p.email === 'string' && typeof p.next === 'string' ? { email: p.email, next: p.next, sentAt: Number(p.sentAt) || 0 } : null;
  } catch {
    return null;
  }
}
