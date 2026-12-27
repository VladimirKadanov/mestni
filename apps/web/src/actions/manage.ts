'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { Locale } from '@/i18n/strings';
import { fill } from '@/i18n/translate';
import { ApiError } from '@/lib/errors';
import { serverFields } from '@/lib/owner';
import { MAX_OFFER_DAYS, MAX_RESERVATION_NOTE, revenueErrorMessage, validateOffer, type OfferField } from '@/lib/revenue';
import { authedCall } from '~/lib/api';
import { text, type FormState } from '~/lib/form';
import type { I18n } from '~/lib/i18n';
import { manageHref, type ManagePage } from '~/lib/manage';
import { withQuery } from '~/lib/routes';
import { actionI18n, signInIfNeeded } from './shared';

const refresh = () => revalidatePath('/', 'layout');

function problem(err: unknown, i18n: I18n, venueId: string, page: ManagePage): FormState {
  signInIfNeeded(err, i18n, manageHref(venueId, page));
  // The page was out of date (the plan ended, someone else answered): show what is true now.
  if (err instanceof ApiError && [403, 404, 409].includes(err.status)) refresh();
  return { error: revenueErrorMessage(err, i18n.t) };
}

// ------------------------------------------------------------------ offers

/** Publishes a new offer, or changes `offerId`. */
export async function saveOffer(locale: Locale, venueId: string, offerId: string | null, _: FormState, form: FormData): Promise<FormState> {
  const i18n = actionI18n(locale);
  const { t } = i18n;
  const wrong = (fields: OfferField[]): FormState => ({
    error: fields
      .map((f) => (f === 'title' ? t.manageOffers.titleRequired : f === 'dates' ? fill(t.manageOffers.datesInvalid, { days: MAX_OFFER_DAYS }) : t.errors.generic))
      .join(' '),
    fields: fields.flatMap((f) => (f === 'dates' ? ['startsOn', 'endsOn'] : [f])),
  });
  const draft = { title: text(form, 'title'), body: text(form, 'body'), startsOn: text(form, 'startsOn'), endsOn: text(form, 'endsOn') };
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(draft.startsOn) || !day.test(draft.endsOn)) return wrong(['dates']);
  const bad = validateOffer(draft);
  if (bad.length) return wrong(bad);
  try {
    await authedCall((api) =>
      offerId
        ? api.PATCH('/v1/offers/{offerId}', { params: { path: { offerId } }, body: draft })
        : api.POST('/v1/venues/{venueId}/offers', { params: { path: { venueId } }, body: draft }),
    );
  } catch (err) {
    const fields = serverFields(err, ['title', 'body', 'startsOn', 'endsOn'] as const);
    if (fields.length) return wrong([...new Set(fields.map((f): OfferField => (f === 'title' || f === 'body' ? f : 'dates')))]);
    return problem(err, i18n, venueId, '/offers');
  }
  refresh();
  return { ok: i18n.w.form.saved };
}

export async function deleteOffer(locale: Locale, venueId: string, offerId: string): Promise<FormState> {
  const i18n = actionI18n(locale);
  try {
    await authedCall((api) => api.DELETE('/v1/offers/{offerId}', { params: { path: { offerId } } }));
  } catch (err) {
    return problem(err, i18n, venueId, '/offers');
  }
  refresh();
  return {};
}

// ------------------------------------------------------------------ reservations

export async function saveReservationSettings(locale: Locale, venueId: string, _: FormState, form: FormData): Promise<FormState> {
  const i18n = actionI18n(locale);
  const body = {
    enabled: text(form, 'enabled') === 'yes',
    maxPartySize: Number(text(form, 'maxPartySize')),
    minNoticeHours: Number(text(form, 'minNoticeHours')),
    maxDaysAhead: Number(text(form, 'maxDaysAhead')),
  };
  try {
    await authedCall((api) => api.PUT('/v1/venues/{venueId}/reservation-settings', { params: { path: { venueId } }, body }));
  } catch (err) {
    return problem(err, i18n, venueId, '/reservations');
  }
  refresh();
  return { ok: i18n.w.form.saved };
}

export async function answerReservation(
  locale: Locale,
  venueId: string,
  reservationId: string,
  answer: 'confirm' | 'decline',
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const i18n = actionI18n(locale);
  const note = text(form, 'note').slice(0, MAX_RESERVATION_NOTE);
  const request = { params: { path: { reservationId } }, body: note ? { note } : {} };
  let emailSent: boolean;
  try {
    ({ emailSent } = await authedCall((api) =>
      answer === 'confirm'
        ? api.POST('/v1/reservations/{reservationId}/confirm', request)
        : api.POST('/v1/reservations/{reservationId}/decline', request),
    ));
  } catch (err) {
    return problem(err, i18n, venueId, '/reservations');
  }
  refresh();
  // This form is gone from the fresh page, so the page itself says whom to call.
  if (!emailSent) redirect(i18n.to(withQuery(manageHref(venueId, '/reservations'), { call: reservationId })));
  return {};
}

// ------------------------------------------------------------------ photos

export async function deleteOwnerPhoto(locale: Locale, venueId: string, photoId: string): Promise<FormState> {
  const i18n = actionI18n(locale);
  try {
    await authedCall((api) => api.DELETE('/v1/venues/{venueId}/owner-photos/{photoId}', { params: { path: { venueId, photoId } } }));
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 404)) return problem(err, i18n, venueId, '/photos');
  }
  refresh();
  return {};
}
