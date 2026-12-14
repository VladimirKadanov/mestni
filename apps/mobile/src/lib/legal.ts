import type { Locale } from '@/i18n/strings';

/**
 * Public privacy policy and terms of use, built from site/ in the repo and
 * published to GitHub Pages by .github/workflows/pages.yml. The same URLs go
 * into App Store Connect and Google Play. Change this one constant if the
 * pages move to a custom domain.
 */
export const LEGAL_BASE_URL = 'https://vladimirkadanov.github.io/mestni';

export type LegalDoc = 'privacy' | 'terms';

/** Bulgarian pages sit at the root, English ones under /en/. */
export function legalUrl(doc: LegalDoc, locale: Locale): string {
  return `${LEGAL_BASE_URL}/${locale === 'en' ? 'en/' : ''}${doc}/`;
}
