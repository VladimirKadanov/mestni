import type { Strings } from '@/i18n/strings';
import { ApiError, errorMessage } from './errors';
import type { Me } from './types';

/**
 * Plain helpers for Sign in with Apple and Google (no native modules here,
 * so they can be unit-tested). The native parts are in socialSignIn.ts.
 */

/** Lowercase hex of some bytes, e.g. a SHA-256 digest or a random nonce. */
export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

/** "Мария Иванова" from Apple's name parts; null when Apple shared none. */
export function appleFullName(name: { givenName?: string | null; familyName?: string | null } | null | undefined): string | null {
  if (!name) return null;
  const joined = [name.givenName, name.familyName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' ');
  return joined || null;
}

/** Message for a failed Apple or Google sign-in (server codes from /v1/auth/apple and /v1/auth/google). */
export function socialSignInErrorMessage(err: unknown, t: Strings): string {
  if (err instanceof ApiError) {
    switch (err.code) {
      case 'invalid_token':
        return t.socialAuth.invalidToken;
      case 'email_required':
        return t.socialAuth.emailRequired;
      case 'sign_in_unavailable':
        return t.socialAuth.unavailable;
      default:
        return errorMessage(err, t);
    }
  }
  if (err instanceof SocialSignInError) {
    return err.reason === 'playServices' ? t.socialAuth.playServices : t.socialAuth.failed;
  }
  return t.socialAuth.failed;
}

/** A failure on the phone before anything reached our server. */
export class SocialSignInError extends Error {
  constructor(
    readonly reason: 'failed' | 'playServices',
    message: string = reason,
  ) {
    super(message);
    this.name = 'SocialSignInError';
  }
}

/** "имейл, Apple" for the quiet line in Profile, email first. */
export function signInMethodsLabel(methods: Me['signInMethods'], t: Strings): string {
  const order: Me['signInMethods'] = ['email', 'apple', 'google'];
  return order.filter((m) => methods.includes(m)).map((m) => t.socialAuth.methods[m]).join(', ');
}
