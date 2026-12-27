import { notFound } from 'next/navigation';
import { strings, type Locale, type Strings } from '@/i18n/strings';
import { href } from './routes';
import { webStrings, type WebStrings } from './strings';

export interface I18n {
  locale: Locale;
  /** The app's own words (apps/mobile/src/i18n/strings.ts), shared so both say the same. */
  t: Strings;
  /** Words only the website needs. */
  w: WebStrings;
  /** A link in this language. */
  to: (path: string) => string;
}

export function isLocale(v: string): v is Locale {
  return v === 'bg' || v === 'en';
}

export function i18nFor(locale: Locale): I18n {
  return { locale, t: strings[locale], w: webStrings[locale], to: (path) => href(locale, path) };
}

/** From a page's or layout's `params`. */
export async function getI18n(params: Promise<{ locale: string }>): Promise<I18n> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return i18nFor(locale);
}
