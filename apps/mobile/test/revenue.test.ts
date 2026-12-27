import { describe, expect, it } from 'vitest';
import { strings } from '@/i18n/strings';
import { ApiError } from '@/lib/errors';
import { euroLabel, shortDay, sofiaTime } from '@/lib/format';
import {
  bookableDays,
  isOpenReservation,
  offerDates,
  offerPatch,
  planEnd,
  reservationBody,
  reservationWhen,
  revenueErrorMessage,
  statRows,
  timeSlots,
  validateOffer,
  validateReservation,
} from '@/lib/revenue';

const bg = strings.bg;
const winter = (hhmm: string) => new Date(`2027-01-15T${hhmm}:00+02:00`);

describe('reservation times', () => {
  it('offer half hours from 07:00 to 23:30 on a later day', () => {
    const slots = timeSlots('2027-01-16', { minNoticeHours: 2 }, winter('12:00'));
    expect(slots[0]).toBe('07:00');
    expect(slots.at(-1)).toBe('23:30');
    expect(slots).toHaveLength(34);
  });

  it('respect the notice by the clock in Sofia, in winter and summer', () => {
    expect(timeSlots('2027-01-15', { minNoticeHours: 2 }, winter('17:00'))[0]).toBe('19:30');
    expect(timeSlots('2027-07-01', { minNoticeHours: 0 }, new Date('2027-07-01T15:10:00Z'))[0]).toBe('18:30');
    expect(timeSlots('2027-01-15', { minNoticeHours: 2 }, winter('22:00'))).toEqual([]);
    expect(timeSlots('2027-01-16', { minNoticeHours: 24 }, winter('12:00'))[0]).toBe('12:30');
    expect(sofiaTime(winter('00:05'))).toBe('00:05');
  });

  it('list days from the first with a free time to the limit', () => {
    expect(bookableDays({ minNoticeHours: 2, maxDaysAhead: 2 }, winter('12:00'))).toEqual(['2027-01-15', '2027-01-16', '2027-01-17']);
    expect(bookableDays({ minNoticeHours: 2, maxDaysAhead: 2 }, winter('22:30'))).toEqual(['2027-01-16', '2027-01-17']);
    expect(bookableDays({ minNoticeHours: 72, maxDaysAhead: 1 }, winter('12:00'))).toEqual([]);
  });
});

describe('reservation form', () => {
  const draft = { date: '2027-01-16', time: '19:30', partySize: 2, guestName: ' Ани ', guestPhone: '+359 88 123 4567', note: ' ' };
  it('checks and builds the request', () => {
    expect(validateReservation(draft)).toEqual([]);
    expect(validateReservation({ ...draft, time: null, guestName: ' ', guestPhone: 'abc' })).toEqual(['time', 'guestName', 'guestPhone']);
    expect(reservationBody(draft)).toEqual({ date: '2027-01-16', time: '19:30', partySize: 2, guestName: 'Ани', guestPhone: '+359 88 123 4567' });
    expect(reservationWhen({ date: '2027-01-16', time: '19:30' }, bg)).toBe('сб, 16 яну · 19:30');
  });

  it('knows what can still change', () => {
    const at = '2027-01-15T17:30:00Z';
    expect(isOpenReservation({ status: 'pending', startsAt: at }, winter('12:00'))).toBe(true);
    expect(isOpenReservation({ status: 'confirmed', startsAt: at }, winter('20:00'))).toBe(false);
    expect(isOpenReservation({ status: 'declined', startsAt: at }, winter('12:00'))).toBe(false);
  });
});

describe('offers', () => {
  const offer = { id: 'x', title: 'Обедно меню', body: '', startsOn: '2027-01-10', endsOn: '2027-01-31' };
  it('say until when, and from when if not started', () => {
    expect(offerDates(offer, bg, '2027-01-15')).toBe('до 31 януари 2027');
    expect(offerDates(offer, strings.en, '2027-01-01')).toBe('10 January 2027 to 31 January 2027');
  });

  it('check title and length', () => {
    expect(validateOffer(offer)).toEqual([]);
    expect(validateOffer({ ...offer, title: ' ' })).toEqual(['title']);
    expect(validateOffer({ ...offer, endsOn: '2027-01-09' })).toEqual(['dates']);
    expect(validateOffer({ ...offer, endsOn: '2027-04-11' })).toEqual([]); // 92 days
    expect(validateOffer({ ...offer, endsOn: '2027-04-12' })).toEqual(['dates']);
  });

  it('send only what changed', () => {
    expect(offerPatch(offer, { ...offer, title: 'Обедно меню ' })).toEqual({});
    expect(offerPatch(offer, { ...offer, endsOn: '2027-02-01' })).toEqual({ endsOn: '2027-02-01' });
  });
});

describe('plans and statistics', () => {
  it('end a plan the day before the same date', () => {
    expect(planEnd('2027-01-15', 1)).toBe('2027-02-14');
    expect(planEnd('2027-01-01', 12)).toBe('2027-12-31');
    expect(planEnd('2027-12-15', 1)).toBe('2028-01-14');
    expect(planEnd('2027-01-31', 1)).toBe('2027-02-28');
  });

  it('show advertisement rows only when there was one', () => {
    const none = { views: 1, calls: 0, websiteOpens: 0, menuOpens: 0, highlightViews: 0, highlightOpens: 0, reservations: 0, saves: 0, reviews: 0 };
    expect(statRows(none, none)).not.toContain('highlightViews');
    expect(statRows({ ...none, highlightViews: 3 }, none)).toEqual(expect.arrayContaining(['highlightViews', 'highlightOpens']));
  });

  it('format prices and days', () => {
    expect(euroLabel(29000, 'bg')).toBe('290 €');
    expect(euroLabel(650, 'bg')).toBe('6,50 €');
    expect(euroLabel(2950, 'en')).toBe('€29.50');
    expect(shortDay('2027-01-17', strings.en)).toBe('Sun, 17 Jan');
  });
});

describe('texts', () => {
  it('explain each error code', () => {
    const say = (code: string) => revenueErrorMessage(new ApiError(409, code, 'x'), bg);
    for (const code of [
      'plan_required', 'offer_limit_reached', 'offer_hidden', 'reservations_unavailable', 'party_too_large', 'too_far_ahead',
      'too_soon', 'reservation_exists', 'reservation_limit_reached', 'reservation_closed', 'plan_overlap', 'venue_not_claimed',
      'plan_ended', 'photo_limit_reached',
    ]) {
      expect(say(code), code).not.toBe(bg.errors.generic);
    }
    expect(say('something_new')).toBe(bg.errors.generic);
  });

  // App Store rule 3.1.3(g): owners' screens must not sell the plan. Only the admin screens show its price.
  it('name no price for the plan outside the admin screens', () => {
    for (const s of [strings.bg, strings.en]) {
      expect(JSON.stringify([s.manage, s.manageReservations, s.ads])).not.toMatch(/€|евро|euro|stripe|https?:/i);
    }
  });
});
