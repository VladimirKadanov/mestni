import { describe, expect, it } from 'vitest';
import { venueLink } from '@/lib/share';

const venue = { id: 'abc', location: { lat: 42.69, lng: 23.32 } };

describe('venueLink', () => {
  it('is the page on the site, in the language of the app', () => {
    expect(venueLink(venue, 'bg', 'https://example.test/')).toBe('https://example.test/venue/abc');
    expect(venueLink(venue, 'en', 'https://example.test')).toBe('https://example.test/en/venue/abc');
  });
  it('is a map link while there is no site', () => {
    expect(venueLink(venue, 'bg', undefined)).toContain('42.69');
    expect(venueLink(venue, 'bg', ' ')).toContain('google');
  });
});
