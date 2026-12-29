'use server';

import { revalidatePath } from 'next/cache';
import { redirect, unstable_rethrow } from 'next/navigation';
import type { Locale } from '@/i18n/strings';
import { ApiError, errorMessage } from '@/lib/errors';
import { ownerErrorMessage, replyBody, serverFields, venueDraft, venuePatch, VENUE_FIELDS, validateClaim, claimBody } from '@/lib/owner';
import type { ReportReason } from '@/lib/types';
import { visitErrorMessage } from '@/lib/visit';
import { sofiaISODate } from '@/lib/format';
import { authedCall } from '~/lib/api';
import { getVenue } from '~/lib/data';
import { text, type FormState } from '~/lib/form';
import { isUuid } from '~/lib/routes';
import { actionI18n, signInIfNeeded } from './shared';

/** After a change every open page of the site should show it. */
const refresh = () => revalidatePath('/', 'layout');

// ------------------------------------------------------------------ reviews

export interface ReviewDraft {
  rating: number;
  body: string;
  visitedOn: string;
}
export type SaveReviewResult = { reviewId: string } | { error: string };

export async function saveReview(locale: Locale, venueId: string, reviewId: string | null, draft: ReviewDraft): Promise<SaveReviewResult> {
  const i18n = actionI18n(locale);
  const { t, w } = i18n;
  if (![1, 2, 3, 4, 5].includes(draft.rating)) return { error: t.review.ratingRequired };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.visitedOn)) return { error: w.review.dateRequired };
  if (draft.visitedOn > sofiaISODate()) return { error: w.review.futureDate };
  const body = { rating: draft.rating, body: String(draft.body).trim().slice(0, 4000), visitedOn: draft.visitedOn };
  try {
    const saved = await authedCall((api) =>
      reviewId
        ? api.PATCH('/v1/reviews/{reviewId}', { params: { path: { reviewId } }, body })
        : api.POST('/v1/venues/{venueId}/reviews', { params: { path: { venueId } }, body }),
    );
    refresh();
    return { reviewId: saved.id };
  } catch (err) {
    signInIfNeeded(err, i18n, `/venue/${venueId}/review`);
    return { error: ownerErrorMessage(err, t) };
  }
}

export async function deleteReview(locale: Locale, venueId: string, reviewId: string): Promise<FormState> {
  const i18n = actionI18n(locale);
  try {
    await authedCall((api) => api.DELETE('/v1/reviews/{reviewId}', { params: { path: { reviewId } } }));
  } catch (err) {
    signInIfNeeded(err, i18n, `/venue/${venueId}/review`);
    return { error: errorMessage(err, i18n.t) };
  }
  refresh();
  redirect(i18n.to(`/venue/${isUuid(venueId) ? venueId : ''}`));
}

export async function deletePhoto(locale: Locale, venueId: string, photoId: string): Promise<FormState> {
  const i18n = actionI18n(locale);
  try {
    await authedCall((api) => api.DELETE('/v1/photos/{photoId}', { params: { path: { photoId } } }));
  } catch (err) {
    signInIfNeeded(err, i18n, `/venue/${venueId}/review`);
    if (!(err instanceof ApiError && err.status === 404)) return { error: errorMessage(err, i18n.t) };
  }
  refresh();
  return {};
}

export async function confirmVisit(
  locale: Locale,
  reviewId: string,
  at: { lat: number; lng: number; accuracyM: number },
): Promise<FormState> {
  const { t } = actionI18n(locale);
  try {
    await authedCall((api) =>
      api.POST('/v1/reviews/{reviewId}/visit-verification', {
        params: { path: { reviewId } },
        body: { lat: at.lat, lng: at.lng, accuracyM: at.accuracyM },
      }),
    );
  } catch (error) {
    return { error: visitErrorMessage({ kind: 'error', error }, t, true) };
  }
  refresh();
  return { ok: t.visit.verified };
}

export async function reportReview(locale: Locale, reviewId: string, _: FormState, form: FormData): Promise<FormState> {
  const i18n = actionI18n(locale);
  const reason = text(form, 'reason') as ReportReason;
  if (!(reason in i18n.t.report.reasons)) return { error: i18n.t.report.question };
  const note = text(form, 'note').slice(0, 1000);
  try {
    await authedCall((api) =>
      api.POST('/v1/reviews/{reviewId}/reports', { params: { path: { reviewId } }, body: { reason, ...(note ? { note } : {}) } }),
    );
  } catch (err) {
    signInIfNeeded(err, i18n, `/report/${reviewId}`);
    return { error: errorMessage(err, i18n.t) };
  }
  return { ok: i18n.t.report.thanks };
}

// ------------------------------------------------------------------ owners

export async function saveReply(locale: Locale, venueId: string, reviewId: string, _: FormState, form: FormData): Promise<FormState> {
  const i18n = actionI18n(locale);
  const body = replyBody(text(form, 'body'));
  if (!body) return { error: i18n.t.ownerReply.required, fields: ['body'] };
  try {
    await authedCall((api) => api.PUT('/v1/reviews/{reviewId}/reply', { params: { path: { reviewId } }, body: { body } }));
  } catch (err) {
    signInIfNeeded(err, i18n, `/venue/${venueId}`);
    return { error: replyError(err, i18n.t) };
  }
  refresh();
  return { ok: i18n.w.form.saved };
}

export async function deleteReply(locale: Locale, venueId: string, reviewId: string): Promise<FormState> {
  const i18n = actionI18n(locale);
  try {
    await authedCall((api) => api.DELETE('/v1/reviews/{reviewId}/reply', { params: { path: { reviewId } } }));
  } catch (err) {
    signInIfNeeded(err, i18n, `/venue/${venueId}`);
    return { error: replyError(err, i18n.t) };
  }
  refresh();
  return {};
}

function replyError(err: unknown, t: ReturnType<typeof actionI18n>['t']): string {
  if (err instanceof ApiError && err.status === 403) return t.ownerReply.forbidden;
  if (err instanceof ApiError && err.status === 404) return t.ownerReply.reviewGone;
  return errorMessage(err, t);
}

export async function saveVenue(locale: Locale, venueId: string, _: FormState, form: FormData): Promise<FormState> {
  const i18n = actionI18n(locale);
  const { t } = i18n;
  const e = t.venueEdit;
  const messages = { phone: e.phoneInvalid, website: e.websiteInvalid, openingHours: e.hoursInvalid, menuUrl: e.menuInvalid, priceLevel: e.invalid };
  const wrong = (fields: (keyof typeof messages)[]): FormState => ({
    error: fields.length === 1 ? messages[fields[0]!] : e.invalid,
    fields,
  });
  const price = Number(text(form, 'priceLevel'));
  let venue;
  try {
    venue = await getVenue(venueId);
  } catch (err) {
    unstable_rethrow(err); // "no such page" is Next's to handle
    return { error: errorMessage(err, t) };
  }
  const { patch, errors } = venuePatch(venueDraft(venue), {
    phone: text(form, 'phone'),
    website: text(form, 'website'),
    // Without JavaScript the hours are typed (components/HoursEditor.tsx).
    openingHours: text(form, form.has('openingHoursText') ? 'openingHoursText' : 'openingHours'),
    menuUrl: text(form, 'menuUrl'),
    priceLevel: price || null,
  });
  if (errors.length) return wrong(errors);
  if (Object.keys(patch).length) {
    try {
      await authedCall((api) => api.PATCH('/v1/venues/{venueId}', { params: { path: { venueId } }, body: patch }));
    } catch (err) {
      signInIfNeeded(err, i18n, `/venue/${venueId}/edit`);
      const fields = serverFields(err, VENUE_FIELDS);
      if (fields.length) return wrong(fields);
      return { error: err instanceof ApiError && err.status === 403 ? e.forbidden : errorMessage(err, t) };
    }
    refresh();
  }
  return { ok: i18n.w.form.saved };
}

export async function claimVenue(locale: Locale, venueId: string, _: FormState, form: FormData): Promise<FormState> {
  const i18n = actionI18n(locale);
  const { t } = i18n;
  // Photos come in the next step, on the claim itself.
  const draft = { contactEmail: text(form, 'contactEmail'), contactPhone: text(form, 'contactPhone'), note: text(form, 'note'), photoCount: 1 };
  const bad = validateClaim(draft);
  if (bad.length) return { error: bad[0] === 'contactEmail' ? t.claim.emailInvalid : t.claim.phoneInvalid, fields: bad };
  try {
    await authedCall((api) => api.POST('/v1/venues/{venueId}/claims', { params: { path: { venueId } }, body: claimBody(draft) }));
  } catch (err) {
    signInIfNeeded(err, i18n, `/venue/${venueId}/claim`);
    if (err instanceof ApiError && err.code === 'rate_limited') return { error: t.claim.rateLimited };
    return { error: ownerErrorMessage(err, t) };
  }
  redirect(i18n.to('/profile/claims'));
}

export async function withdrawClaim(locale: Locale, claimId: string): Promise<FormState> {
  const i18n = actionI18n(locale);
  try {
    await authedCall((api) => api.DELETE('/v1/me/claims/{claimId}', { params: { path: { claimId } } }));
  } catch (err) {
    signInIfNeeded(err, i18n, '/profile/claims');
    return { error: ownerErrorMessage(err, i18n.t) };
  }
  refresh();
  return {};
}
