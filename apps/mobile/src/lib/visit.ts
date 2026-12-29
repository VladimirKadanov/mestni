import type { Strings } from '@/i18n/strings';
import { ApiError } from './errors';
import { daysBetween, sofiaISODate } from './format';
import type { LocationProblem } from './locationProblem';
import type { Review } from './types';

/**
 * "Confirm your visit": the server accepts it only while the visit date is
 * today or yesterday in Bulgaria and the phone is at the venue (see
 * POST /v1/reviews/{reviewId}/visit-verification). The app offers it under
 * the same date rule; the distance is for the server to judge.
 */
export function canConfirmVisit(
  review: Pick<Review, 'visitedOn' | 'isVerifiedVisit'> | null | undefined,
  today: string = sofiaISODate(),
): boolean {
  if (!review || review.isVerifiedVisit) return false;
  const days = daysBetween(review.visitedOn, today);
  return days === 0 || days === 1;
}

/** Where a confirmation attempt ended, for the message under the button. */
export type VisitOutcome =
  | { kind: 'verified' }
  | { kind: 'location'; problem: LocationProblem }
  | { kind: 'error'; error: unknown };

/** The sentence for a failed confirmation (server error codes first, then the phone's location problems). */
export function visitErrorMessage(outcome: Exclude<VisitOutcome, { kind: 'verified' }>, t: Strings, web = false): string {
  if (outcome.kind === 'location') {
    switch (outcome.problem) {
      case 'denied':
        return t.visit.denied;
      case 'blocked':
        return web ? t.near.blockedWeb : t.visit.blocked;
      case 'servicesOff':
        return t.near.servicesOff;
      case 'timeout':
        return t.visit.timeout;
      case 'unavailable':
        return t.near.unavailable;
    }
  }
  const err = outcome.error;
  if (!(err instanceof ApiError)) return t.errors.generic;
  switch (err.code) {
    case 'too_far':
      return t.visit.tooFar;
    case 'location_inaccurate':
      return t.visit.inaccurate;
    case 'visit_too_old':
      return t.visit.tooOld;
    case 'review_hidden':
      return t.visit.hidden;
    case 'rate_limited':
      return t.errors.rateLimited;
    case 'network_error':
    case 'timeout':
      return t.errors.network;
    case 'unauthorized':
      return t.errors.unauthorized;
    default:
      return t.errors.generic;
  }
}
