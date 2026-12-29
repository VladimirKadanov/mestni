import type { Locale } from '@/i18n/strings';
import type { LatLng } from './geo';
import { mapsWebUrl } from './maps';

/**
 * The link people send for a venue: its page on the website once
 * EXPO_PUBLIC_SITE_URL is set, and the place on a map until then.
 */
export function venueLink(venue: { id: string; location: LatLng }, locale: Locale, siteUrl: string | undefined): string {
  const site = siteUrl?.trim().replace(/\/+$/, '');
  if (!site) return mapsWebUrl(venue.location, 'show');
  return `${site}${locale === 'en' ? '/en' : ''}/venue/${venue.id}`;
}
