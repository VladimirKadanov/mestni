import type { VenueDetail } from '@/lib/types';
import { photoSrc } from './photos';

/** What search engines read to show the score and address beside the link (schema.org Restaurant). */
export function venueJsonLd(v: VenueDetail, url: string, site: string, cityNameText: string): string {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    name: v.name,
    ...(v.nameLatin ? { alternateName: v.nameLatin } : {}),
    url,
    address: {
      '@type': 'PostalAddress',
      ...(v.address ? { streetAddress: v.address } : {}),
      addressLocality: cityNameText,
      addressCountry: 'BG',
    },
    geo: { '@type': 'GeoCoordinates', latitude: v.location.lat, longitude: v.location.lng },
    ...(v.phone ? { telephone: v.phone } : {}),
    ...(v.priceLevel ? { priceRange: '€'.repeat(v.priceLevel) } : {}),
    ...(v.cuisines.length ? { servesCuisine: v.cuisines.map((c) => c.nameEn) } : {}),
    ...(v.menuUrl ? { hasMenu: v.menuUrl } : {}),
    ...(v.coverPhoto ? { image: site + photoSrc(v.coverPhoto.urls.large) } : {}),
    ...(v.score.value != null
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: v.score.value.toFixed(2),
            reviewCount: v.score.reviewCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };
  // "<" could end the script tag early (names and addresses are other people's text).
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
