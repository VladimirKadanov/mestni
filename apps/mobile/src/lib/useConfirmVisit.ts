import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { api, call } from './api';
import { ensureLocationAccess, locationErrorStatus, readPrecisePosition } from './location';
import { useInvalidateAfterReview, venueKey } from './queries';
import type { Review, VenueDetail } from './types';
import type { VisitOutcome } from './visit';

export type ConfirmVisitPhase = 'idle' | 'locating' | 'sending';

/**
 * "Confirm your visit": only after a tap, ask for location permission (if
 * needed), take one fresh high-accuracy fix, send it once to
 * POST /v1/reviews/{reviewId}/visit-verification. The server keeps only the
 * fact. On success the venue page (myReview, score, reviews) is refreshed.
 */
export function useConfirmVisit(review: Pick<Review, 'id'>, venueId: string) {
  const qc = useQueryClient();
  const invalidate = useInvalidateAfterReview();
  const [phase, setPhase] = useState<ConfirmVisitPhase>('idle');
  const [outcome, setOutcome] = useState<VisitOutcome | null>(null);

  const confirm = useCallback(async () => {
    if (phase !== 'idle') return;
    setOutcome(null);
    setPhase('locating');
    try {
      const access = await ensureLocationAccess(true);
      if (access !== 'granted') {
        setOutcome({ kind: 'location', problem: access ?? 'denied' });
        return;
      }
      let position;
      try {
        position = await readPrecisePosition();
      } catch (err) {
        setOutcome({ kind: 'location', problem: await locationErrorStatus(err) });
        return;
      }
      setPhase('sending');
      const updated = await call(
        api.POST('/v1/reviews/{reviewId}/visit-verification', {
          params: { path: { reviewId: review.id } },
          body: {
            lat: position.lat,
            lng: position.lng,
            ...(position.accuracyM != null && position.accuracyM >= 0 ? { accuracyM: position.accuracyM } : {}),
          },
        }),
      );
      qc.setQueryData<VenueDetail>(venueKey(venueId), (old) =>
        old && old.myReview?.id === updated.id ? { ...old, myReview: updated } : old,
      );
      // Verified visits weigh more: the score may change.
      invalidate(venueId);
      setOutcome({ kind: 'verified' });
    } catch (err) {
      setOutcome({ kind: 'error', error: err });
    } finally {
      setPhase('idle');
    }
  }, [phase, review.id, venueId, qc, invalidate]);

  return { phase, outcome, confirm };
}
