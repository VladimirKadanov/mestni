'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { Locale } from '@/i18n/strings';
import { ApiError, errorMessage } from '@/lib/errors';
import { serverFields } from '@/lib/owner';
import { authedCall } from '~/lib/api';
import { INVOICE_FIELDS, isInterval, isStripeUrl, tidyInvoice, validateInvoice, type InvoiceField } from '~/lib/billing';
import { text, type FormState } from '~/lib/form';
import type { I18n } from '~/lib/i18n';
import { actionI18n, signInIfNeeded } from './shared';

const planPath = (venueId: string) => `/business/venues/${venueId}/plan`;

function problem(err: unknown, i18n: I18n, venueId: string): FormState {
  signInIfNeeded(err, i18n, planPath(venueId));
  const p = i18n.w.plan;
  if (err instanceof ApiError) {
    if (err.status === 403) return { error: p.forbidden };
    // The page was out of date: show what is true now.
    if (err.code === 'plan_active' || err.code === 'invoice_request_pending') revalidatePath('/', 'layout');
    if (err.code === 'plan_active') return { error: p.alreadyActive };
    if (err.code === 'invoice_request_pending') return { error: p.alreadyAsked };
    if (err.code === 'card_payments_unavailable') return { error: p.cardUnavailable };
  }
  return { error: errorMessage(err, i18n.t) };
}

function toStripe(url: string, i18n: I18n): FormState {
  if (!isStripeUrl(url)) return { error: i18n.t.errors.generic };
  redirect(url);
}

export async function payByCard(locale: Locale, venueId: string, _: FormState, form: FormData): Promise<FormState> {
  const i18n = actionI18n(locale);
  const interval = text(form, 'interval');
  if (!isInterval(interval)) return { error: i18n.w.plan.chooseTitle };
  let url: string;
  try {
    ({ url } = await authedCall((api) =>
      api.POST('/v1/venues/{venueId}/billing/checkout', { params: { path: { venueId } }, body: { interval, locale: i18n.locale } }),
    ));
  } catch (err) {
    return problem(err, i18n, venueId);
  }
  return toStripe(url, i18n);
}

export async function manageBilling(locale: Locale, venueId: string): Promise<FormState> {
  const i18n = actionI18n(locale);
  let url: string;
  try {
    ({ url } = await authedCall((api) =>
      api.POST('/v1/venues/{venueId}/billing/portal', { params: { path: { venueId } }, body: { locale: i18n.locale } }),
    ));
  } catch (err) {
    return problem(err, i18n, venueId);
  }
  return toStripe(url, i18n);
}

export async function askForInvoice(locale: Locale, venueId: string, _: FormState, form: FormData): Promise<FormState> {
  const i18n = actionI18n(locale);
  const p = i18n.w.plan;
  const wrong = (fields: InvoiceField[]): FormState => ({
    error:
      fields.length === 1
        ? { companyName: p.companyInvalid, eik: p.eikInvalid, vatNumber: p.vatInvalid, address: p.addressInvalid, email: p.emailInvalid }[fields[0]!]
        : p.check,
    fields,
  });
  const interval = text(form, 'interval');
  if (!isInterval(interval)) return { error: p.chooseTitle };
  const draft = tidyInvoice({
    companyName: text(form, 'companyName'),
    eik: text(form, 'eik'),
    vatNumber: text(form, 'vatNumber'),
    address: text(form, 'address'),
    email: text(form, 'email'),
  });
  const bad = validateInvoice(draft);
  if (bad.length) return wrong(bad);
  const { vatNumber, ...rest } = draft;
  try {
    await authedCall((api) =>
      api.POST('/v1/venues/{venueId}/billing/invoice-request', {
        params: { path: { venueId } },
        body: { ...rest, interval, ...(vatNumber ? { vatNumber } : {}) },
      }),
    );
  } catch (err) {
    const fields = serverFields(err, INVOICE_FIELDS);
    return fields.length ? wrong(fields) : problem(err, i18n, venueId);
  }
  revalidatePath('/', 'layout');
  return {};
}

export async function withdrawInvoice(locale: Locale, venueId: string): Promise<FormState> {
  const i18n = actionI18n(locale);
  try {
    await authedCall((api) => api.DELETE('/v1/venues/{venueId}/billing/invoice-request', { params: { path: { venueId } } }));
  } catch (err) {
    // Already answered or withdrawn elsewhere: the fresh page says which.
    if (!(err instanceof ApiError && err.status === 404)) return problem(err, i18n, venueId);
  }
  revalidatePath('/', 'layout');
  return {};
}
