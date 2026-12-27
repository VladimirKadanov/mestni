import type { Locale } from '@/i18n/strings';
import { isValidEmail } from '@/lib/owner';

export type Interval = 'month' | 'year';
export const INTERVALS: readonly Interval[] = ['month', 'year'];
export const isInterval = (v: string): v is Interval => v === 'month' || v === 'year';

/** "29 €" / "€29", with cents only when there are any. */
export function money(cents: number, currency: string, locale: Locale): string {
  return new Intl.NumberFormat(locale === 'bg' ? 'bg-BG' : 'en-IE', {
    style: 'currency',
    currency,
    minimumFractionDigits: cents % 100 ? 2 : 0,
  }).format(cents / 100);
}

export interface InvoiceDraft {
  companyName: string;
  eik: string;
  vatNumber: string;
  address: string;
  email: string;
}
export type InvoiceField = keyof InvoiceDraft;
export const INVOICE_FIELDS: readonly InvoiceField[] = ['companyName', 'eik', 'vatNumber', 'address', 'email'];

/** People copy these numbers with spaces, and "bg" in small letters. */
export function tidyInvoice(d: InvoiceDraft): InvoiceDraft {
  return { ...d, eik: d.eik.replace(/\s/g, ''), vatNumber: d.vatNumber.replace(/\s/g, '').toUpperCase() };
}

/** Fields to fix before asking for an invoice (empty: ready). Expects a tidied draft. */
export function validateInvoice(d: InvoiceDraft): InvoiceField[] {
  const bad: InvoiceField[] = [];
  if (!d.companyName) bad.push('companyName');
  if (!/^(\d{9}|\d{13})$/.test(d.eik)) bad.push('eik');
  if (d.vatNumber && !/^[A-Z]{2}[0-9A-Z]{2,13}$/.test(d.vatNumber)) bad.push('vatNumber');
  if (!d.address) bad.push('address');
  if (!isValidEmail(d.email)) bad.push('email');
  return bad;
}

/** Only Stripe's own pages: the address comes from the API, but a payment link deserves the check. */
export function isStripeUrl(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'https:' && (hostname === 'checkout.stripe.com' || hostname === 'billing.stripe.com');
  } catch {
    return false;
  }
}
