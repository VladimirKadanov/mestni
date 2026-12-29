'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { Locale } from '@/i18n/strings';
import { ApiError } from '@/lib/errors';
import { HIDE_REASONS, MAX_DECISION_NOTE, ownerErrorMessage } from '@/lib/owner';
import { revenueErrorMessage } from '@/lib/revenue';
import { authedCall } from '~/lib/api';
import { text, type FormState } from '~/lib/form';
import type { I18n } from '~/lib/i18n';
import { manageHref } from '~/lib/manage';
import { withQuery } from '~/lib/routes';
import { actionI18n, signInIfNeeded } from './shared';

/** The API checks the role on every call; these only pass on what an administrator decided. */

const refresh = () => revalidatePath('/', 'layout');

function problem(err: unknown, i18n: I18n, back: string, message = ownerErrorMessage): FormState {
  signInIfNeeded(err, i18n, back);
  // Someone else decided first, or the role is gone: show what is true now.
  if (err instanceof ApiError && [403, 404, 409].includes(err.status)) refresh();
  return { error: message(err, i18n.t) };
}

/** Back to the queue, where the page says how it went. */
function done(i18n: I18n, path: string, query: Record<string, string | number | undefined>): never {
  refresh();
  redirect(i18n.to(withQuery(path, query)));
}
const mail = (sent: boolean) => (sent ? undefined : 'failed');

// ------------------------------------------------------------------ reports

export async function hideReview(locale: Locale, reviewId: string, _: FormState, form: FormData): Promise<FormState> {
  const i18n = actionI18n(locale);
  const { t } = i18n;
  const reason = HIDE_REASONS.find((r) => r === text(form, 'reason'));
  const explanation = text(form, 'explanation');
  if (!reason) return { error: t.admin.reasonRequired };
  if (!explanation || explanation.length > MAX_DECISION_NOTE) return { error: t.admin.explanationRequired, fields: ['explanation'] };
  let sent: boolean;
  try {
    ({ emailSent: sent } = await authedCall((api) =>
      api.POST('/v1/admin/reviews/{reviewId}/hide', { params: { path: { reviewId } }, body: { reason, explanation } }),
    ));
  } catch (err) {
    return problem(err, i18n, '/admin/reports');
  }
  done(i18n, '/admin/reports', { done: 'hidden', mail: mail(sent) });
}

export async function rejectReport(locale: Locale, reportId: string): Promise<FormState> {
  const i18n = actionI18n(locale);
  try {
    await authedCall((api) => api.POST('/v1/admin/reports/{reportId}/reject', { params: { path: { reportId } } }));
  } catch (err) {
    return problem(err, i18n, '/admin/reports');
  }
  done(i18n, '/admin/reports', { done: 'rejected' });
}

// ------------------------------------------------------------------ claims

export async function decideClaim(locale: Locale, claimId: string, decision: 'approve' | 'reject', _: FormState, form: FormData): Promise<FormState> {
  const i18n = actionI18n(locale);
  const note = text(form, 'note').slice(0, MAX_DECISION_NOTE);
  if (decision === 'reject' && !note) return { error: i18n.t.admin.noteRequired, fields: ['note'] };
  const params = { path: { claimId } };
  let d;
  try {
    d = await authedCall((api) =>
      decision === 'approve'
        ? api.POST('/v1/admin/claims/{claimId}/approve', { params, body: note ? { note } : {} })
        : api.POST('/v1/admin/claims/{claimId}/reject', { params, body: { note } }),
    );
  } catch (err) {
    return problem(err, i18n, '/admin/claims');
  }
  done(i18n, '/admin/claims', {
    done: d.status,
    review: d.hiddenReviewId ? 'hidden' : undefined,
    others: d.rejectedClaimIds.length || undefined,
    mail: mail(d.emailSent),
  });
}

export async function removeOwner(locale: Locale, venueId: string, profileId: string): Promise<FormState> {
  const i18n = actionI18n(locale);
  try {
    await authedCall((api) => api.DELETE('/v1/admin/venues/{venueId}/owners/{profileId}', { params: { path: { venueId, profileId } } }));
  } catch (err) {
    return problem(err, i18n, '/admin/claims?status=approved');
  }
  done(i18n, '/admin/claims', { status: 'approved', done: 'removed' });
}

// ------------------------------------------------------------------ paid plans

export async function dismissRequest(locale: Locale, requestId: string, _: FormState, form: FormData): Promise<FormState> {
  const i18n = actionI18n(locale);
  const note = text(form, 'note').slice(0, 500);
  if (!note) return { error: i18n.t.admin.noteRequired, fields: ['note'] };
  try {
    await authedCall((api) => api.POST('/v1/admin/invoice-requests/{requestId}/dismiss', { params: { path: { requestId } }, body: { note } }));
  } catch (err) {
    return problem(err, i18n, '/admin/plans', revenueErrorMessage);
  }
  done(i18n, '/admin/plans', { done: 'dismissed' });
}

export async function createPlan(locale: Locale, venueId: string, invoiceRequestId: string | null, _: FormState, form: FormData): Promise<FormState> {
  const i18n = actionI18n(locale);
  const p = i18n.t.adminPlans;
  const [startsOn, endsOn, note] = [text(form, 'startsOn'), text(form, 'endsOn'), text(form, 'note').slice(0, 500)];
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(startsOn) || !day.test(endsOn) || endsOn < startsOn) return { error: p.datesInvalid, fields: ['startsOn', 'endsOn'] };
  const back = `/admin/plans/${venueId}`;
  let sent: boolean;
  try {
    ({ emailSent: sent } = await authedCall((api) =>
      api.POST('/v1/admin/venues/{venueId}/plans', {
        params: { path: { venueId } },
        body: {
          startsOn,
          endsOn,
          source: text(form, 'source') === 'trial' ? 'trial' : 'invoice',
          includesHighlight: text(form, 'highlight') === 'yes',
          ...(note ? { note } : {}),
          ...(invoiceRequestId ? { invoiceRequestId } : {}),
        },
      }),
    ));
  } catch (err) {
    if (invoiceRequestId && err instanceof ApiError && err.code === 'not_found') return { error: p.requestClosed };
    return problem(err, i18n, back, revenueErrorMessage);
  }
  done(i18n, back, { done: 'created', mail: mail(sent) });
}

export async function endPlan(locale: Locale, planId: string): Promise<FormState> {
  const i18n = actionI18n(locale);
  try {
    await authedCall((api) => api.POST('/v1/admin/plans/{planId}/end', { params: { path: { planId } } }));
  } catch (err) {
    return problem(err, i18n, '/admin/plans', revenueErrorMessage);
  }
  refresh();
  return {};
}

// ------------------------------------------------------------------ offers

export async function hideOffer(locale: Locale, venueId: string, offerId: string, _: FormState, form: FormData): Promise<FormState> {
  const i18n = actionI18n(locale);
  const explanation = text(form, 'explanation').slice(0, MAX_DECISION_NOTE);
  if (!explanation) return { error: i18n.t.admin.explanationRequired, fields: ['explanation'] };
  try {
    await authedCall((api) => api.POST('/v1/admin/offers/{offerId}/hide', { params: { path: { offerId } }, body: { explanation } }));
  } catch (err) {
    return problem(err, i18n, manageHref(venueId, '/offers'), revenueErrorMessage);
  }
  refresh();
  return {};
}

export async function restoreOffer(locale: Locale, venueId: string, offerId: string): Promise<FormState> {
  const i18n = actionI18n(locale);
  try {
    await authedCall((api) => api.POST('/v1/admin/offers/{offerId}/restore', { params: { path: { offerId } } }));
  } catch (err) {
    return problem(err, i18n, manageHref(venueId, '/offers'), revenueErrorMessage);
  }
  refresh();
  return {};
}
