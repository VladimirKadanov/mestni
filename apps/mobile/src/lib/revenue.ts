/**
 * The paid plan and what comes with it: offers, reservations, statistics.
 * Plain TypeScript (no React Native) so it is unit-tested in Node.
 *
 * The app never shows a price for the plan and never links to paying for it
 * (App Store rule 3.1.3(g), docs/paid-features.md).
 */
import type { Strings } from '@/i18n/strings';
import { fill } from '@/i18n/translate';
import { ApiError } from './errors';
import { daysBetween, longDate, shiftISODate, shortDay, sofiaISODate, sofiaTime } from './format';
import { isValidPhone, ownerErrorMessage } from './owner';
import type {
  ManagedOffer,
  Offer,
  ReservationInput,
  ReservationRules,
  ReservationStatus,
  VenueStatsTotals,
} from './types';

export const MAX_OFFER_TITLE = 80;
export const MAX_OFFER_BODY = 500;
/** First and last day included; the API's `max_offer_days`. */
export const MAX_OFFER_DAYS = 92;
export const MAX_OWNER_PHOTOS = 10;
export const MAX_RESERVATION_NOTE = 500;
export const MAX_GUEST_NAME = 80;

// ------------------------------------------------------------------ reservations: guest

const FIRST_SLOT = 7 * 60;
const LAST_SLOT = 23 * 60 + 30;

/**
 * Half-hour times on `date` that respect the venue's notice, by the clock in
 * Sofia. Opening hours are not applied here: the app's form hides times
 * outside them (openForVisit) until the guest asks for all.
 */
export function timeSlots(date: string, rules: Pick<ReservationRules, 'minNoticeHours'>, now: Date = new Date()): string[] {
  // One minute of slack, so a slot doesn't expire while the form is sent.
  const earliest = new Date(now.getTime() + rules.minNoticeHours * 3_600_000 + 60_000);
  const firstDate = sofiaISODate(earliest);
  if (date < firstDate) return [];
  const from = date === firstDate ? sofiaTime(earliest) : '00:00';
  const out: string[] = [];
  for (let m = FIRST_SLOT; m <= LAST_SLOT; m += 30) {
    const slot = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    if (slot >= from) out.push(slot);
  }
  return out;
}

/** Days a guest can pick: from the first with a free time to the venue's limit. */
export function bookableDays(rules: Pick<ReservationRules, 'minNoticeHours' | 'maxDaysAhead'>, now: Date = new Date()): string[] {
  const today = sofiaISODate(now);
  const days: string[] = [];
  for (let i = 0; i <= rules.maxDaysAhead; i++) {
    const day = shiftISODate(today, i);
    if (days.length || timeSlots(day, rules, now).length) days.push(day);
  }
  return days;
}

export interface ReservationDraft {
  date: string;
  time: string | null;
  partySize: number;
  guestName: string;
  guestPhone: string;
  note: string;
}
export type ReservationField = 'time' | 'guestName' | 'guestPhone' | 'note';

export function validateReservation(d: ReservationDraft): ReservationField[] {
  const bad: ReservationField[] = [];
  if (!d.time) bad.push('time');
  if (!d.guestName.trim() || d.guestName.trim().length > MAX_GUEST_NAME) bad.push('guestName');
  if (!isValidPhone(d.guestPhone)) bad.push('guestPhone');
  if (d.note.trim().length > MAX_RESERVATION_NOTE) bad.push('note');
  return bad;
}

export function reservationBody(d: ReservationDraft): ReservationInput {
  const note = d.note.trim();
  return {
    date: d.date,
    time: d.time ?? '',
    partySize: d.partySize,
    guestName: d.guestName.trim(),
    guestPhone: d.guestPhone.trim(),
    ...(note ? { note } : {}),
  };
}

/** "пт, 15 яну · 19:30". */
export function reservationWhen(r: { date: string; time: string }, t: Strings): string {
  return `${shortDay(r.date, t)} · ${r.time}`;
}

/** Green for confirmed, paprika for everything that waits or ended. */
export function reservationTone(status: ReservationStatus): 'trust' | 'primary' {
  return status === 'confirmed' ? 'trust' : 'primary';
}

/** The guest or the venue can still change it. */
export function isOpenReservation(r: { status: ReservationStatus; startsAt: string }, now: Date = new Date()): boolean {
  return (r.status === 'pending' || r.status === 'confirmed') && new Date(r.startsAt).getTime() > now.getTime();
}

// ------------------------------------------------------------------ offers

/** "до 31 януари 2027", or both days when it hasn't started. */
export function offerDates(o: Pick<Offer, 'startsOn' | 'endsOn'>, t: Strings, today: string = sofiaISODate()): string {
  return o.startsOn > today
    ? fill(t.offers.fromTo, { from: longDate(o.startsOn, t), to: longDate(o.endsOn, t) })
    : fill(t.offers.until, { date: longDate(o.endsOn, t) });
}

export interface OfferDraft {
  title: string;
  body: string;
  startsOn: string;
  endsOn: string;
}
export type OfferField = 'title' | 'body' | 'dates';

export function newOfferDraft(today: string = sofiaISODate()): OfferDraft {
  return { title: '', body: '', startsOn: today, endsOn: shiftISODate(today, 29) };
}

export function validateOffer(d: OfferDraft): OfferField[] {
  const bad: OfferField[] = [];
  const title = d.title.trim();
  if (!title || title.length > MAX_OFFER_TITLE) bad.push('title');
  if (d.body.trim().length > MAX_OFFER_BODY) bad.push('body');
  const length = daysBetween(d.startsOn, d.endsOn) + 1;
  if (length < 1 || length > MAX_OFFER_DAYS) bad.push('dates');
  return bad;
}

/** The PATCH body: only what changed. */
export function offerPatch(original: Offer, d: OfferDraft): Partial<OfferDraft> {
  const patch: Partial<OfferDraft> = {};
  if (d.title.trim() !== original.title) patch.title = d.title.trim();
  if (d.body.trim() !== original.body) patch.body = d.body.trim();
  if (d.startsOn !== original.startsOn) patch.startsOn = d.startsOn;
  if (d.endsOn !== original.endsOn) patch.endsOn = d.endsOn;
  return patch;
}

export function offerTone(status: ManagedOffer['status']): 'trust' | 'primary' {
  return status === 'running' ? 'trust' : 'primary';
}

// ------------------------------------------------------------------ statistics

export const STATS_PERIODS = [7, 30, 90] as const;

/** Rows of the statistics screen; the advertisement's only when it was shown. */
export function statRows(totals: VenueStatsTotals, previous: VenueStatsTotals): (keyof VenueStatsTotals)[] {
  const always: (keyof VenueStatsTotals)[] = ['views', 'calls', 'websiteOpens', 'menuOpens', 'saves', 'reviews', 'reservations'];
  const ad: (keyof VenueStatsTotals)[] = ['highlightViews', 'highlightOpens'];
  return [...always, ...ad.filter((k) => totals.highlightViews + previous.highlightViews + totals[k] + previous[k] > 0)];
}

// ------------------------------------------------------------------ administration

/** The last day of a plan that starts on `from`: a calendar month, quarter or year, last day included. */
export function planEnd(from: string, months: number): string {
  const [y, m, d] = from.split('-').map(Number) as [number, number, number];
  const target = y * 12 + (m - 1) + months;
  const year = Math.floor(target / 12);
  const month = target % 12;
  const lastOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  // 31 January + 1 month is 28 February, whole; otherwise the day before.
  if (d > lastOfMonth) return `${year}-${String(month + 1).padStart(2, '0')}-${String(lastOfMonth).padStart(2, '0')}`;
  return shiftISODate(`${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, -1);
}

// ------------------------------------------------------------------ errors

/** A sentence for the error codes of offers, reservations and plans; anything else as usual. */
export function revenueErrorMessage(err: unknown, t: Strings): string {
  if (err instanceof ApiError) {
    switch (err.code) {
      case 'plan_required':
        return t.manageOffers.ended;
      case 'offer_limit_reached':
        return t.manageOffers.limit;
      case 'offer_hidden':
        return t.manageOffers.hiddenError;
      case 'reservations_unavailable':
        return t.reserve.unavailable;
      case 'party_too_large':
        return t.reserve.tooLarge;
      case 'too_far_ahead':
        return t.reserve.tooFar;
      case 'too_soon':
        return t.reserve.tooSoon;
      case 'reservation_exists':
        return t.reserve.exists;
      case 'reservation_limit_reached':
        return t.reserve.limit;
      case 'reservation_closed':
        return t.reserve.closed;
      case 'plan_overlap':
        return t.adminPlans.overlap;
      case 'venue_not_claimed':
        return t.adminPlans.notClaimed;
      case 'plan_ended':
        return t.adminPlans.planEnded;
      case 'photo_limit_reached':
        return fill(t.managePhotos.limit, { max: MAX_OWNER_PHOTOS });
    }
  }
  return ownerErrorMessage(err, t);
}
