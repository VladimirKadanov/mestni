/**
 * Sign in with Apple and Google in the browser. The person goes to the
 * provider's page and comes back with a form post that carries an identity
 * token; the API checks it exactly as it checks the app's. Nothing here needs
 * a secret, and no script of theirs runs on our pages.
 */
import type { Locale } from '@/i18n/strings';

export type SocialProvider = 'google' | 'apple';
export const isSocialProvider = (v: string): v is SocialProvider => v === 'google' || v === 'apple';

/** What must match when the person comes back, kept in a short-lived cookie. */
export interface SocialStart {
  provider: SocialProvider;
  state: string;
  nonce: string;
  next: string;
  locale: Locale;
}

export const socialReturnUrl = (site: string, provider: SocialProvider): string => `${site}/api/auth/${provider}`;

export function authorizeUrl(start: SocialStart, clientId: string, site: string): string {
  const common = {
    client_id: clientId,
    redirect_uri: socialReturnUrl(site, start.provider),
    response_mode: 'form_post',
    state: start.state,
    nonce: start.nonce,
  };
  const [page, query] =
    start.provider === 'google'
      ? ['https://accounts.google.com/o/oauth2/v2/auth', { ...common, response_type: 'id_token', scope: 'openid email', prompt: 'select_account', hl: start.locale }]
      : ['https://appleid.apple.com/auth/authorize', { ...common, response_type: 'code id_token', scope: 'name email' }];
  return `${page}?${new URLSearchParams(query).toString().replace(/\+/g, '%20')}`;
}

/** The cookie as written by us; null for anything else. */
export function readStart(raw: string | undefined): SocialStart | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Partial<Record<keyof SocialStart, unknown>>;
    if (typeof s.provider !== 'string' || !isSocialProvider(s.provider)) return null;
    if (typeof s.state !== 'string' || !s.state || typeof s.nonce !== 'string' || !s.nonce || typeof s.next !== 'string') return null;
    if (s.locale !== 'bg' && s.locale !== 'en') return null;
    return { provider: s.provider, state: s.state, nonce: s.nonce, next: s.next, locale: s.locale };
  } catch {
    return null;
  }
}

/** Apple sends the name once, on the first sign-in, as JSON: `{"name":{"firstName":…,"lastName":…}}`. */
export function appleName(user: string | null): { givenName?: string; familyName?: string } | null {
  if (!user) return null;
  try {
    const name = (JSON.parse(user) as { name?: { firstName?: unknown; lastName?: unknown } } | null)?.name;
    const text = (v: unknown) => (typeof v === 'string' ? v : undefined);
    return name ? { givenName: text(name.firstName), familyName: text(name.lastName) } : null;
  } catch {
    return null;
  }
}
