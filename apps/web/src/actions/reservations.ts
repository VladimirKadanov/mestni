'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { Locale } from '@/i18n/strings';
import { serverFields } from '@/lib/owner';
import { reservationBody, revenueErrorMessage, validateReservation, type ReservationField } from '@/lib/revenue';
import { authedCall } from '~/lib/api';
import { text, type FormState } from '~/lib/form';
import { actionI18n, signInIfNeeded } from './shared';

const refresh = () => revalidatePath('/', 'layout');

export async function requestReservation(locale: Locale, venueId: string, _: FormState, form: FormData): Promise<FormState> {
  const i18n = actionI18n(locale);
  const { t } = i18n;
  const messages: Record<ReservationField, string> = {
    time: t.reserve.timeRequired,
    guestName: t.reserve.nameInvalid,
    guestPhone: t.reserve.phoneInvalid,
    note: t.errors.generic,
  };
  const wrong = (fields: ReservationField[]): FormState => ({ error: fields.map((f) => messages[f]).join(' '), fields });
  const draft = {
    date: text(form, 'date'),
    time: text(form, 'time') || null,
    partySize: Number(text(form, 'partySize')),
    guestName: text(form, 'guestName'),
    guestPhone: text(form, 'guestPhone'),
    note: text(form, 'note'),
  };
  const bad = validateReservation(draft);
  if (bad.length) return wrong(bad);
  let sent: string;
  try {
    ({ id: sent } = await authedCall((api) => api.POST('/v1/venues/{venueId}/reservations', { params: { path: { venueId } }, body: reservationBody(draft) })));
  } catch (err) {
    signInIfNeeded(err, i18n, `/venue/${venueId}/reserve`);
    const fields = serverFields(err, ['time', 'guestName', 'guestPhone', 'note'] as const);
    return fields.length ? wrong(fields) : { error: revenueErrorMessage(err, t) };
  }
  refresh();
  redirect(i18n.to(`/reservations?sent=${sent}`));
}

export async function cancelReservation(locale: Locale, reservationId: string): Promise<FormState> {
  const i18n = actionI18n(locale);
  try {
    await authedCall((api) => api.POST('/v1/me/reservations/{reservationId}/cancel', { params: { path: { reservationId } } }));
  } catch (err) {
    signInIfNeeded(err, i18n, '/reservations');
    return { error: revenueErrorMessage(err, i18n.t) };
  }
  refresh();
  return {};
}
