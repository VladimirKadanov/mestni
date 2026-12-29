import 'server-only';
import type { Locale } from '@/i18n/strings';
import { authedCall, publicCall } from './api';
import { socialClientId } from './env';
import { href, safeNext, withQuery } from './routes';
import { setSession } from './session';
import type { SocialProvider } from './social';

interface Session {
  token: string;
  expiresAt: string;
  isNewUser: boolean;
  user: { locale: string; displayName: string | null };
}

/** Keeps the session and says where to go: to `next`, by way of choosing a name when there is none. */
export async function finishSignIn(session: Session, locale: Locale, next: string): Promise<string> {
  await setSession(session.token, session.expiresAt);
  // New accounts start in Bulgarian: remember the language they signed up in, for later emails.
  if (session.isNewUser && locale !== session.user.locale) {
    await authedCall((api) => api.PATCH('/v1/me', { body: { locale } })).catch(() => {});
  }
  const to = safeNext(next);
  return session.user.displayName ? to : withQuery(href(locale, '/welcome'), { next: to });
}

/** The buttons to show: set up here and accepted by the API. */
export async function socialProviders(): Promise<SocialProvider[]> {
  const here = (['google', 'apple'] as const).filter((p) => socialClientId(p));
  if (!here.length) return [];
  // Email always works, so a failed question only hides the buttons.
  const there = await publicCall((api) => api.GET('/v1/auth/providers')).catch(() => null);
  return there ? here.filter((p) => there[p]) : [];
}
