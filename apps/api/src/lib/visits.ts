// Verified visits. A method checks its evidence and either throws an ApiError
// or lets markVisitVerified record the result. Only 'location' exists so far;
// 'receipt' and 'manual' are allowed by the schema for later.

import type { Queryable } from '../db.js';
import { ApiError } from './errors.js';

export type VisitVerificationMethod = 'location' | 'receipt' | 'manual';

export interface LocationEvidence {
  lat: number;
  lng: number;
  accuracyM?: number | undefined;
}

/**
 * The phone must be at the venue: within verified_visit_radius_m of it, plus
 * the reported accuracy (counted up to the radius again), and report an
 * accuracy no worse than verified_visit_max_accuracy_m. The coordinates are
 * used for this one distance check only; they are not stored or logged.
 */
export async function checkLocationVisit(db: Queryable, reviewId: string, at: LocationEvidence): Promise<void> {
  const { rows } = await db.query<{ distance_m: number; radius_m: number; max_accuracy_m: number }>(
    `select st_distance(r.location, st_makepoint($2, $3)::geography) as distance_m,
            (select value from app_settings where key = 'verified_visit_radius_m') as radius_m,
            (select value from app_settings where key = 'verified_visit_max_accuracy_m') as max_accuracy_m
       from reviews rv join restaurants r on r.id = rv.restaurant_id
      where rv.id = $1`,
    [reviewId, at.lng, at.lat],
  );
  const row = rows[0];
  if (!row) throw new ApiError(404, 'not_found', 'Review not found');
  const accuracy = at.accuracyM ?? 0;
  if (accuracy > row.max_accuracy_m) {
    throw new ApiError(422, 'location_inaccurate', 'The location is not accurate enough; try again outdoors or with GPS on');
  }
  // The distance itself is not returned, so the endpoint can't be used to
  // locate a venue (or a phone) more precisely than "near it or not".
  if (row.distance_m > row.radius_m + Math.min(accuracy, row.radius_m)) {
    throw new ApiError(422, 'too_far', 'You are not at the venue');
  }
}

/** Marks the review as a verified visit. Call after a method's check passed. */
export async function markVisitVerified(db: Queryable, reviewId: string, method: VisitVerificationMethod): Promise<void> {
  await db.query(
    `update reviews
        set is_verified_visit = true, visit_verified_at = now(), visit_verification_method = $2
      where id = $1 and not is_verified_visit`,
    [reviewId, method],
  );
}
