import { describe, expect, it } from 'vitest';
import { strings } from '@/i18n/strings';
import { ApiError } from '@/lib/errors';
import { sofiaISODate } from '@/lib/format';
import { canConfirmVisit, visitErrorMessage } from '@/lib/visit';

describe('canConfirmVisit', () => {
  const today = '2026-12-14';
  const review = (visitedOn: string, isVerifiedVisit = false) => ({ visitedOn, isVerifiedVisit });

  it('allows a visit today or yesterday that is not yet verified', () => {
    expect(canConfirmVisit(review('2026-12-14'), today)).toBe(true);
    expect(canConfirmVisit(review('2026-12-13'), today)).toBe(true);
  });

  it('refuses older visits, verified ones and no review', () => {
    expect(canConfirmVisit(review('2026-12-12'), today)).toBe(false);
    expect(canConfirmVisit(review('2026-12-14', true), today)).toBe(false);
    expect(canConfirmVisit(null, today)).toBe(false);
  });

  it('works across month and year ends', () => {
    expect(canConfirmVisit(review('2026-12-31'), '2027-01-01')).toBe(true);
    expect(canConfirmVisit(review('2026-02-28'), '2026-03-01')).toBe(true);
    expect(canConfirmVisit(review('2026-02-27'), '2026-03-01')).toBe(false);
  });

  it('counts days in Europe/Sofia, not UTC', () => {
    // 23:30 UTC on 13 Dec is already 14 Dec in Sofia (UTC+2).
    const sofiaToday = sofiaISODate(new Date('2026-12-13T23:30:00Z'));
    expect(sofiaToday).toBe('2026-12-14');
    expect(canConfirmVisit(review('2026-12-12'), sofiaToday)).toBe(false);
    expect(canConfirmVisit(review('2026-12-13'), sofiaToday)).toBe(true);
    // Summer time (UTC+3): 21:30 UTC on 30 June is 1 July in Sofia.
    expect(sofiaISODate(new Date('2026-06-30T21:30:00Z'))).toBe('2026-07-01');
  });
});

describe('visitErrorMessage', () => {
  const t = strings.bg;
  const api = (status: number, code: string) => ({ kind: 'error' as const, error: new ApiError(status, code, '') });

  it('names each server code', () => {
    expect(visitErrorMessage(api(422, 'too_far'), t)).toBe(t.visit.tooFar);
    expect(visitErrorMessage(api(422, 'location_inaccurate'), t)).toBe(t.visit.inaccurate);
    expect(visitErrorMessage(api(422, 'visit_too_old'), t)).toBe(t.visit.tooOld);
    expect(visitErrorMessage(api(422, 'review_hidden'), t)).toBe(t.visit.hidden);
    expect(visitErrorMessage(api(429, 'rate_limited'), t)).toBe(t.errors.rateLimited);
    expect(visitErrorMessage({ kind: 'error', error: ApiError.network() }, t)).toBe(t.errors.network);
    expect(visitErrorMessage(api(500, 'internal_error'), t)).toBe(t.errors.generic);
  });

  it('explains location problems on the phone', () => {
    expect(visitErrorMessage({ kind: 'location', problem: 'denied' }, t)).toBe(t.visit.denied);
    expect(visitErrorMessage({ kind: 'location', problem: 'blocked' }, t)).toBe(t.visit.blocked);
    expect(visitErrorMessage({ kind: 'location', problem: 'blocked' }, t, true)).toBe(t.near.blockedWeb);
    expect(visitErrorMessage({ kind: 'location', problem: 'timeout' }, t)).toBe(t.visit.timeout);
    expect(visitErrorMessage({ kind: 'location', problem: 'servicesOff' }, t)).toBe(t.near.servicesOff);
  });
});
