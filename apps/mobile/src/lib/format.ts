/**
 * Turning API data into the words and numbers the screens show.
 * Plain TypeScript (no React Native) so it is unit-tested in Node.
 */
import { formatScore } from '@mestni/ui/src/theme/tokens';
import type { Locale, Strings } from '@/i18n/strings';
import { fill, formatInteger, plural } from '@/i18n/translate';
import type { Cuisine, Score, UserList, VenueSummary } from './types';

/** The venue's name for this language: the Latin-script name in English when there is one. */
export function venueName(v: Pick<VenueSummary, 'name' | 'nameLatin'>, locale: Locale): string {
  return locale === 'en' && v.nameLatin ? v.nameLatin : v.name;
}

/** The name in the other script, shown small under the main name, or null. */
export function venueAltName(v: Pick<VenueSummary, 'name' | 'nameLatin'>, locale: Locale): string | null {
  if (!v.nameLatin || v.nameLatin === v.name) return null;
  return locale === 'en' ? v.name : v.nameLatin;
}

export function cuisineName(c: Cuisine, locale: Locale): string {
  return locale === 'en' ? c.nameEn : c.nameBg;
}

export function cityName(c: { nameBg: string; nameEn: string }, locale: Locale): string {
  return locale === 'en' ? c.nameEn : c.nameBg;
}

/** €, €€, €€€ or €€€€ (Bulgaria uses the euro since 2026). */
export function priceLabel(level: number | null | undefined): string | null {
  if (level == null || level < 1) return null;
  return '€'.repeat(Math.min(4, Math.round(level)));
}

/** 350 м / 1,2 км in Bulgarian; 350 m / 1.2 km in English. */
export function distanceLabel(meters: number, locale: Locale): string {
  const m = Math.max(0, meters);
  // Round first, then pick the unit, so 996 m reads "1,0 км" and not "1000 м".
  const roundedM = Math.max(10, Math.round(m / 10) * 10);
  if (roundedM < 1000) return `${roundedM} ${locale === 'bg' ? 'м' : 'm'}`;
  const tenths = Math.round(m / 100);
  const km = tenths < 100 ? (tenths / 10).toFixed(1) : String(Math.round(m / 1000));
  return `${locale === 'bg' ? km.replace('.', ',') : km} ${locale === 'bg' ? 'км' : 'km'}`;
}

/** A search radius: whole kilometres without a decimal ("3 км", "10 km"). */
export function radiusLabel(meters: number, locale: Locale): string {
  if (meters >= 1000 && meters % 1000 === 0) return `${meters / 1000} ${locale === 'bg' ? 'км' : 'km'}`;
  return distanceLabel(meters, locale);
}

/** "Българска, Скара · €€ · 1,2 км": cuisines (two at most), price, distance. */
export function venueMeta(v: VenueSummary, locale: Locale): string {
  const parts: string[] = [];
  const cuisines = v.cuisines.slice(0, 2).map((c) => cuisineName(c, locale));
  if (cuisines.length) parts.push(cuisines.join(', '));
  const price = priceLabel(v.priceLevel);
  if (price) parts.push(price);
  if (v.distanceM != null) parts.push(distanceLabel(v.distanceM, locale));
  else if (!cuisines.length && v.address) parts.push(v.address);
  return parts.join(' · ');
}

export function reviewCountLabel(count: number, t: Strings, locale: Locale): string {
  return plural(t.venue.reviews, count, locale);
}

/** What a screen reader says for the score tile, and the caption beside it. */
export function scoreLabel(score: Score, t: Strings, locale: Locale): string {
  if (score.value == null) return t.venue.noScore;
  return fill(t.venue.score, { score: formatScore(score.value, locale) });
}

export { formatScore, formatInteger };

/** A list's name: the app's own words for the two default lists, the person's for the rest. */
export function listName(list: Pick<UserList, 'kind' | 'name'>, t: Strings): string {
  if (list.kind === 'want_to_visit') return t.lists.wantToVisit;
  if (list.kind === 'favorites') return t.lists.favorites;
  return list.name ?? '';
}

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

/** Today's date on the phone's clock as YYYY-MM-DD (not UTC: a review at 00:30 is "today"). */
export function localISODate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Today's date in Sofia as YYYY-MM-DD. The server checks that `visitedOn` is
 * not in the future by the Bulgarian calendar, so the review form uses this
 * (a phone in Tokyo just after midnight is still "yesterday" in Sofia).
 *
 * Bulgaria is UTC+2, and UTC+3 under EU summer time: from 01:00 UTC on the
 * last Sunday of March to 01:00 UTC on the last Sunday of October. Computed
 * by hand so it doesn't depend on the time-zone data a JS engine ships.
 */
export function sofiaISODate(now: Date = new Date()): string {
  return sofiaISO(now).slice(0, 10);
}

/** The time in Sofia as HH:MM. */
export function sofiaTime(now: Date = new Date()): string {
  return sofiaISO(now).slice(11, 16);
}

function sofiaISO(now: Date): string {
  const y = now.getUTCFullYear();
  const lastSunday = (month: number) => {
    const d = new Date(Date.UTC(y, month + 1, 0)); // last day of the month
    return Date.UTC(y, month, d.getUTCDate() - d.getUTCDay(), 1);
  };
  const t = now.getTime();
  const summer = t >= lastSunday(2) && t < lastSunday(9);
  const sofia = new Date(t + (summer ? 3 : 2) * 3_600_000);
  return sofia.toISOString();
}

/** Parse YYYY-MM-DD as a local calendar date (midday, so DST never shifts the day). */
export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12);
}

export function shiftISODate(iso: string, days: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + days);
  return localISODate(d);
}

/** Whole calendar days from `iso` to `today` (both YYYY-MM-DD). */
export function daysBetween(iso: string, today: string): number {
  return Math.round((parseISODate(today).getTime() - parseISODate(iso).getTime()) / 86_400_000);
}

/** "13 декември 2026" / "13 December 2026". */
export function longDate(iso: string, t: Strings): string {
  const d = parseISODate(iso);
  return `${d.getDate()} ${t.dates.months[d.getMonth()]} ${d.getFullYear()}`;
}

/** "пт, 15 яну" / "Fri, 15 Jan": for day chips and reservations. */
export function shortDay(iso: string, t: Strings): string {
  const d = parseISODate(iso);
  return `${t.dates.weekdays[d.getDay()]}, ${d.getDate()} ${t.dates.monthsShort[d.getMonth()]}`;
}

/** "6,50 €" / "€6.50"; whole amounts without decimals. */
export function euroLabel(cents: number, locale: Locale): string {
  const n = cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
  return locale === 'bg' ? `${n.replace('.', ',')} €` : `€${n}`;
}

/** "днес", "вчера", "преди 3 дни", "преди 2 седмици", "преди 5 месеца", "преди 1 година". */
export function relativeDate(isoDateTime: string, t: Strings, locale: Locale, now: Date = new Date()): string {
  const days = Math.max(0, daysBetween(localISODate(new Date(isoDateTime)), localISODate(now)));
  if (days === 0) return t.dates.today;
  if (days === 1) return t.dates.yesterday;
  if (days < 7) return plural(t.dates.daysAgo, days, locale);
  if (days < 30) return plural(t.dates.weeksAgo, Math.floor(days / 7), locale);
  if (days < 365) return plural(t.dates.monthsAgo, Math.floor(days / 30), locale);
  return plural(t.dates.yearsAgo, Math.floor(days / 365), locale);
}

/* ------------------------------------------------------------------ */
/* Input                                                               */
/* ------------------------------------------------------------------ */

/** Loose check before we ask the server: something@something.tld, no spaces. */
export function looksLikeEmail(value: string): boolean {
  const v = value.trim();
  return v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
}

/** Make a website URL tappable: add https:// when the data has none. */
export function websiteHref(raw: string): string {
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

/** Show a website without the scheme and trailing slash: "bistro.bg". */
export function websiteLabel(raw: string): string {
  const label = raw.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
  try {
    // Cyrillic addresses arrive percent-encoded, six characters per letter.
    return decodeURI(label);
  } catch {
    return label;
  }
}

/** tel: link with only the characters a dialer accepts. */
export function phoneHref(raw: string): string {
  // "+359 (0)2 981 0000": the zero is for calls inside the country, not after +359.
  return `tel:${raw.replace(/^(\s*(?:\+|00)[\d\s]*)\(0\)/, '$1').replace(/[^\d+]/g, '')}`;
}

/** Whole seconds from `now` until a moment (both in ms), never below 0. */
export function secondsUntil(until: number, now: number): number {
  return Math.max(0, Math.ceil((until - now) / 1000));
}
