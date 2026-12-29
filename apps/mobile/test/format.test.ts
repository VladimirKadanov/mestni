import { describe, expect, it } from 'vitest';
import { strings } from '@/i18n/strings';
import {
  daysBetween,
  distanceLabel,
  radiusLabel,
  localISODate,
  sofiaISODate,
  longDate,
  looksLikeEmail,
  phoneHref,
  secondsUntil,
  priceLabel,
  relativeDate,
  reviewCountLabel,
  scoreLabel,
  shiftISODate,
  venueAltName,
  venueMeta,
  venueName,
  websiteHref,
  websiteLabel,
} from '@/lib/format';
import type { VenueSummary } from '@/lib/types';

const bg = strings.bg;
const en = strings.en;

const venue: VenueSummary = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Щастливеца',
  nameLatin: 'Shtastlivetsa',
  citySlug: 'sofia',
  address: 'бул. Витоша 27',
  priceLevel: 2,
  location: { lat: 42.69, lng: 23.32 },
  cuisines: [
    { slug: 'bulgarian', nameBg: 'Българска', nameEn: 'Bulgarian' },
    { slug: 'grill', nameBg: 'Скара', nameEn: 'Grill' },
    { slug: 'wine', nameBg: 'Вино', nameEn: 'Wine' },
  ],
  score: { value: 4.314, reviewCount: 128 },
  isClaimed: false,
};

describe('score', () => {
  it('speaks the score with the right decimal separator', () => {
    expect(scoreLabel(venue.score, bg, 'bg')).toBe('Оценка 4,31 от 5');
    expect(scoreLabel(venue.score, en, 'en')).toBe('Score 4.31 out of 5');
  });

  it('says there are too few reviews when the server hides the score', () => {
    expect(scoreLabel({ value: null, reviewCount: 2 }, bg, 'bg')).toBe('Все още няма достатъчно ревюта');
    expect(scoreLabel({ value: null, reviewCount: 0 }, en, 'en')).toBe('Not enough reviews yet');
  });
});

describe('review counts', () => {
  it('uses Bulgarian plural forms', () => {
    expect(reviewCountLabel(1, bg, 'bg')).toBe('1 ревю');
    expect(reviewCountLabel(0, bg, 'bg')).toBe('0 ревюта');
    expect(reviewCountLabel(2, bg, 'bg')).toBe('2 ревюта');
    expect(reviewCountLabel(12345, bg, 'bg')).toBe('12 345 ревюта');
  });

  it('uses English plural forms and thousands commas', () => {
    expect(reviewCountLabel(1, en, 'en')).toBe('1 review');
    expect(reviewCountLabel(1234, en, 'en')).toBe('1,234 reviews');
  });
});

describe('venue names and meta', () => {
  it('shows the Latin name in English and the local one in Bulgarian', () => {
    expect(venueName(venue, 'bg')).toBe('Щастливеца');
    expect(venueName(venue, 'en')).toBe('Shtastlivetsa');
    expect(venueName({ ...venue, nameLatin: null }, 'en')).toBe('Щастливеца');
    expect(venueAltName(venue, 'bg')).toBe('Shtastlivetsa');
    expect(venueAltName(venue, 'en')).toBe('Щастливеца');
    expect(venueAltName({ ...venue, nameLatin: null }, 'bg')).toBeNull();
  });

  it('lists two cuisines, the price and the distance', () => {
    expect(venueMeta(venue, 'bg')).toBe('Българска, Скара · €€');
    expect(venueMeta({ ...venue, distanceM: 1234 }, 'en')).toBe('Bulgarian, Grill · €€ · 1.2 km');
    expect(venueMeta({ ...venue, cuisines: [], priceLevel: null }, 'bg')).toBe('бул. Витоша 27');
  });

  it('formats price levels and distances', () => {
    expect(priceLabel(1)).toBe('€');
    expect(priceLabel(4)).toBe('€€€€');
    expect(priceLabel(null)).toBeNull();
    expect(distanceLabel(347, 'bg')).toBe('350 м');
    expect(distanceLabel(1250, 'bg')).toBe('1,3 км');
    expect(distanceLabel(15_400, 'en')).toBe('15 km');
  });

  it('uses metres under 1 km and km with one decimal above', () => {
    expect(distanceLabel(350, 'en')).toBe('350 m');
    expect(distanceLabel(0, 'bg')).toBe('10 м');
    expect(distanceLabel(994, 'bg')).toBe('990 м');
    // Rounds before choosing the unit: never "1000 м".
    expect(distanceLabel(996, 'bg')).toBe('1,0 км');
    expect(distanceLabel(1000, 'en')).toBe('1.0 km');
    expect(distanceLabel(1234, 'bg')).toBe('1,2 км');
    expect(distanceLabel(1234, 'en')).toBe('1.2 km');
    expect(distanceLabel(9940, 'bg')).toBe('9,9 км');
    // 9.96 km would be "10,0 км": switch to whole kilometres instead.
    expect(distanceLabel(9960, 'bg')).toBe('10 км');
    expect(distanceLabel(49_600, 'en')).toBe('50 km');
  });

  it('labels search radii in whole kilometres', () => {
    expect(radiusLabel(1000, 'bg')).toBe('1 км');
    expect(radiusLabel(3000, 'en')).toBe('3 km');
    expect(radiusLabel(10_000, 'bg')).toBe('10 км');
    expect(radiusLabel(1500, 'bg')).toBe('1,5 км');
    expect(radiusLabel(500, 'en')).toBe('500 m');
  });
});

describe('dates', () => {
  const now = new Date(2026, 11, 13, 10, 0);

  it('writes relative dates in both languages', () => {
    expect(relativeDate(new Date(2026, 11, 13, 8).toISOString(), bg, 'bg', now)).toBe('днес');
    expect(relativeDate(new Date(2026, 11, 12, 23).toISOString(), bg, 'bg', now)).toBe('вчера');
    expect(relativeDate(new Date(2026, 11, 10).toISOString(), bg, 'bg', now)).toBe('преди 3 дни');
    expect(relativeDate(new Date(2026, 11, 6).toISOString(), bg, 'bg', now)).toBe('преди 1 седмица');
    expect(relativeDate(new Date(2026, 9, 1).toISOString(), en, 'en', now)).toBe('2 months ago');
    expect(relativeDate(new Date(2024, 11, 1).toISOString(), bg, 'bg', now)).toBe('преди 2 години');
  });

  it('steps calendar days across months and DST', () => {
    expect(shiftISODate('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftISODate('2026-03-28', 2)).toBe('2026-03-30');
    expect(shiftISODate('2026-10-25', 1)).toBe('2026-10-26');
    expect(daysBetween('2026-12-10', '2026-12-13')).toBe(3);
    expect(localISODate(new Date(2026, 0, 5, 0, 30))).toBe('2026-01-05');
  });

  it('gives the calendar date in Sofia, with summer time', () => {
    // Winter, UTC+2: 22:30 UTC is already the next day in Sofia.
    expect(sofiaISODate(new Date(Date.UTC(2026, 11, 13, 22, 30)))).toBe('2026-12-14');
    expect(sofiaISODate(new Date(Date.UTC(2026, 11, 13, 21, 59)))).toBe('2026-12-13');
    // Summer, UTC+3: 21:30 UTC is the next day.
    expect(sofiaISODate(new Date(Date.UTC(2026, 6, 1, 21, 30)))).toBe('2026-07-02');
    // A phone in Tokyo after its midnight (15:30 UTC) is still on the 13th in Sofia.
    expect(sofiaISODate(new Date(Date.UTC(2026, 11, 13, 15, 30)))).toBe('2026-12-13');
    // Switch days: 2026-03-29 and 2026-10-25 at 01:00 UTC.
    expect(sofiaISODate(new Date(Date.UTC(2026, 2, 29, 21, 30)))).toBe('2026-03-30');
    expect(sofiaISODate(new Date(Date.UTC(2026, 2, 28, 21, 30)))).toBe('2026-03-28');
    expect(sofiaISODate(new Date(Date.UTC(2026, 9, 24, 21, 30)))).toBe('2026-10-25');
    expect(sofiaISODate(new Date(Date.UTC(2026, 9, 25, 21, 30)))).toBe('2026-10-25');
  });

  it('writes long dates with month names', () => {
    expect(longDate('2026-12-13', bg)).toBe('13 декември 2026');
    expect(longDate('2026-12-13', en)).toBe('13 December 2026');
  });
});

it('counts whole seconds down to a moment', () => {
  expect(secondsUntil(60_000, 0)).toBe(60);
  expect(secondsUntil(60_000, 59_001)).toBe(1);
  expect(secondsUntil(60_000, 90_000)).toBe(0);
});

describe('input and links', () => {
  it('checks emails loosely', () => {
    expect(looksLikeEmail(' maria@abv.bg ')).toBe(true);
    expect(looksLikeEmail('maria@abv')).toBe(false);
    expect(looksLikeEmail('maria abv.bg')).toBe(false);
  });

  it('builds tappable links', () => {
    expect(websiteHref('bistro.bg')).toBe('https://bistro.bg');
    expect(websiteHref('http://bistro.bg')).toBe('http://bistro.bg');
    expect(websiteLabel('https://www.bistro.bg/')).toBe('bistro.bg');
    expect(websiteLabel('https://victoria.bg/%D0%BF%D0%B0%D1%80%D0%BA')).toBe('victoria.bg/парк');
    expect(websiteLabel('https://bistro.bg/100%')).toBe('bistro.bg/100%');
    expect(phoneHref('+359 88 123 4567')).toBe('tel:+359881234567');
    expect(phoneHref('+359 (0)2 981 0000')).toBe('tel:+35929810000');
    expect(phoneHref('(02) 981-0000')).toBe('tel:029810000');
  });
});

describe('listName', () => {
  it('translates the default lists and keeps own names', async () => {
    const { listName } = await import('@/lib/format');
    const { strings } = await import('@/i18n/strings');
    expect(listName({ kind: 'want_to_visit', name: null }, strings.bg)).toBe('Искам да посетя');
    expect(listName({ kind: 'favorites', name: null }, strings.en)).toBe('Favorites');
    expect(listName({ kind: 'custom', name: 'За рождени дни' }, strings.en)).toBe('За рождени дни');
  });
});
