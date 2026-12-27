import 'server-only';
import { redirect } from 'next/navigation';
import type { Locale } from '@/i18n/strings';
import { ApiError } from '@/lib/errors';
import { signInHref } from '~/lib/api';
import { i18nFor, isLocale, type I18n } from '~/lib/i18n';

/** Server actions can be called with anything: check the language like any other input. */
export function actionI18n(locale: Locale): I18n {
  return i18nFor(isLocale(locale) ? locale : 'bg');
}

/** The session ended while the page was open: sign in and come back. */
export function signInIfNeeded(err: unknown, i18n: I18n, back: string): void {
  if (err instanceof ApiError && err.status === 401) redirect(signInHref(i18n.locale, back));
}
