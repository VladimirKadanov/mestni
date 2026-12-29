'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { Locale } from '@/i18n/strings';
import { ApiError, errorMessage } from '@/lib/errors';
import { looksLikeEmail } from '@/lib/format';
import { authedCall, publicCall } from '~/lib/api';
import { text, type FormState } from '~/lib/form';
import { isLocale } from '~/lib/i18n';
import { href, safeNext } from '~/lib/routes';
import { clearSession, getPendingSignIn, justSent, setPendingSignIn } from '~/lib/session';
import { finishSignIn } from '~/lib/signIn';
import { actionI18n, signInIfNeeded } from './shared';

export async function sendCode(locale: Locale, next: string, _: FormState, form: FormData): Promise<FormState> {
  const { t, to, locale: lang } = actionI18n(locale);
  const email = text(form, 'email');
  if (!looksLikeEmail(email)) return { error: t.auth.emailInvalid, fields: ['email'] };
  let sentAt = Date.now();
  try {
    await publicCall((api) => api.POST('/v1/auth/email/start', { body: { email, locale: lang } }));
  } catch (err) {
    if (err instanceof ApiError && err.code === 'validation_error') return { error: t.auth.emailInvalid, fields: ['email'] };
    // Asked again too soon for the same address: the code we just sent is still good.
    const pending = err instanceof ApiError && err.code === 'rate_limited' ? await getPendingSignIn() : null;
    if (!pending || !justSent(pending) || pending.email.toLowerCase() !== email.toLowerCase()) return { error: errorMessage(err, t) };
    sentAt = pending.sentAt;
  }
  await setPendingSignIn({ email, next: safeNext(next), sentAt });
  redirect(to('/sign-in/code'));
}

export async function resendCode(locale: Locale): Promise<FormState> {
  const { t, w, to, locale: lang } = actionI18n(locale);
  const pending = await getPendingSignIn();
  if (!pending) redirect(to('/sign-in'));
  try {
    await publicCall((api) => api.POST('/v1/auth/email/start', { body: { email: pending.email, locale: lang } }));
  } catch (err) {
    return { error: errorMessage(err, t) };
  }
  await setPendingSignIn({ ...pending, sentAt: Date.now() });
  return { ok: w.auth.codeSentAgain };
}

export async function verifyCode(locale: Locale, _: FormState, form: FormData): Promise<FormState> {
  const { t, to, locale: lang } = actionI18n(locale);
  const pending = await getPendingSignIn();
  if (!pending) redirect(to('/sign-in'));
  const code = text(form, 'code').replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) return { error: t.auth.invalidCode, fields: ['code'] };
  let session;
  try {
    session = await publicCall((api) => api.POST('/v1/auth/email/verify', { body: { email: pending.email, code } }));
  } catch (err) {
    return { error: errorMessage(err, t), fields: ['code'] };
  }
  redirect(await finishSignIn(session, lang, pending.next));
}

export async function saveName(locale: Locale, next: string, _: FormState, form: FormData): Promise<FormState> {
  const i18n = actionI18n(locale);
  const displayName = text(form, 'displayName');
  if (!displayName) return { error: i18n.t.displayName.required, fields: ['displayName'] };
  try {
    await authedCall((api) => api.PATCH('/v1/me', { body: { displayName } }));
  } catch (err) {
    signInIfNeeded(err, i18n, '/profile');
    return { error: errorMessage(err, i18n.t), fields: ['displayName'] };
  }
  // The name is in the header too.
  revalidatePath('/', 'layout');
  redirect(safeNext(next));
}

/** The language of our emails. The page itself follows its address. */
export async function saveLanguage(locale: Locale, _: FormState, form: FormData): Promise<FormState> {
  const i18n = actionI18n(locale);
  const chosen = text(form, 'locale');
  if (!isLocale(chosen)) return { error: i18n.t.errors.generic };
  try {
    await authedCall((api) => api.PATCH('/v1/me', { body: { locale: chosen } }));
  } catch (err) {
    signInIfNeeded(err, i18n, '/profile');
    return { error: errorMessage(err, i18n.t) };
  }
  return { ok: i18n.w.form.saved };
}

export async function signOut(locale: Locale): Promise<FormState> {
  // Signed out here even if the API can't be reached.
  await authedCall((api) => api.POST('/v1/auth/logout')).catch(() => {});
  await clearSession();
  redirect(href(actionI18n(locale).locale, '/'));
}

export async function deleteAccount(locale: Locale): Promise<FormState> {
  const i18n = actionI18n(locale);
  try {
    await authedCall((api) => api.DELETE('/v1/me'));
  } catch (err) {
    signInIfNeeded(err, i18n, '/profile');
    return { error: errorMessage(err, i18n.t) };
  }
  await clearSession();
  redirect(i18n.to('/'));
}
