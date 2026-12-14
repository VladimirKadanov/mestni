import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, call } from './api';
import { meQueryKey } from './auth';
import type { VenuePatch } from './owner';
import { venueKey } from './queries';
import type { AdminClaim, HideReason } from './types';

// ------------------------------------------------------------------ claims (claimant)

/** Under the profile key, so signing out drops it. */
export const myClaimsKey = [...meQueryKey, 'claims'] as const;

export function useMyClaims(enabled: boolean) {
  return useQuery({
    queryKey: myClaimsKey,
    queryFn: () => call(api.GET('/v1/me/claims')).then((r) => r.items),
    enabled,
  });
}

export function useCreateClaim(venueId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { contactEmail: string; contactPhone: string; note?: string }) =>
      call(api.POST('/v1/venues/{venueId}/claims', { params: { path: { venueId } }, body })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: myClaimsKey }),
  });
}

export function useWithdrawClaim() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (claimId: string) => call(api.DELETE('/v1/me/claims/{claimId}', { params: { path: { claimId } } })),
    onSettled: () => void qc.invalidateQueries({ queryKey: myClaimsKey }),
  });
}

// ------------------------------------------------------------------ owners

export function useUpdateVenue(venueId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: VenuePatch) =>
      call(api.PATCH('/v1/venues/{venueId}', { params: { path: { venueId } }, body: patch })),
    onSuccess: (venue) => {
      qc.setQueryData(venueKey(venueId), venue);
      // Lists and search show the price level too.
      void qc.invalidateQueries({ queryKey: ['venues'] });
    },
  });
}

/** Reply to a review (or replace the reply), or delete it (`body` null). */
export function useSaveReply(venueId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ reviewId, body }: { reviewId: string; body: string | null }) =>
      body == null
        ? call(api.DELETE('/v1/reviews/{reviewId}/reply', { params: { path: { reviewId } } }))
        : call(api.PUT('/v1/reviews/{reviewId}/reply', { params: { path: { reviewId } }, body: { body } })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['venue', venueId, 'reviews'] }),
  });
}

// ------------------------------------------------------------------ administration

const adminKey = ['admin'] as const;
export const adminReportsKey = [...adminKey, 'reports'] as const;
const adminClaimsKey = (status: string) => [...adminKey, 'claims', status] as const;

export function useAdminReports() {
  return useQuery({
    queryKey: adminReportsKey,
    queryFn: () => call(api.GET('/v1/admin/reports')).then((r) => r.items),
  });
}

export function useAdminClaims(status: AdminClaim['status']) {
  return useQuery({
    queryKey: adminClaimsKey(status),
    queryFn: () => call(api.GET('/v1/admin/claims', { params: { query: { status } } })).then((r) => r.items),
  });
}

/** After a moderation decision the venue's reviews and score change. */
function useAfterModeration() {
  const qc = useQueryClient();
  return (venueId?: string) => {
    void qc.invalidateQueries({ queryKey: adminKey });
    if (venueId) void qc.invalidateQueries({ queryKey: ['venue', venueId] });
    void qc.invalidateQueries({ queryKey: ['venues'] });
  };
}

export function useHideReview() {
  const after = useAfterModeration();
  return useMutation({
    mutationFn: (input: { reviewId: string; venueId: string; reason: HideReason; explanation: string }) =>
      call(
        api.POST('/v1/admin/reviews/{reviewId}/hide', {
          params: { path: { reviewId: input.reviewId } },
          body: { reason: input.reason, explanation: input.explanation },
        }),
      ),
    // Not on success alone: after `already_hidden` the queue is stale too.
    onSettled: (_d, _e, input) => after(input.venueId),
  });
}

export function useRejectReport() {
  const after = useAfterModeration();
  return useMutation({
    mutationFn: (reportId: string) =>
      call(api.POST('/v1/admin/reports/{reportId}/reject', { params: { path: { reportId } } })),
    onSettled: () => after(),
  });
}

export function useDecideClaim() {
  const after = useAfterModeration();
  return useMutation({
    mutationFn: (input: { claimId: string; venueId: string; approve: boolean; note: string }) =>
      input.approve
        ? call(
            api.POST('/v1/admin/claims/{claimId}/approve', {
              params: { path: { claimId: input.claimId } },
              body: input.note ? { note: input.note } : {},
            }),
          )
        : call(
            api.POST('/v1/admin/claims/{claimId}/reject', {
              params: { path: { claimId: input.claimId } },
              body: { note: input.note },
            }),
          ),
    onSettled: (_d, _e, input) => after(input.venueId),
  });
}

export function useRemoveOwner() {
  const after = useAfterModeration();
  return useMutation({
    mutationFn: (input: { venueId: string; profileId: string }) =>
      call(
        api.DELETE('/v1/admin/venues/{venueId}/owners/{profileId}', {
          params: { path: { venueId: input.venueId, profileId: input.profileId } },
        }),
      ),
    onSettled: (_d, _e, input) => after(input.venueId),
  });
}

/** Where a proof image is served (admins only, with the session's Authorization header). */
export function proofPath(claimId: string, proofId: string): string {
  return `/v1/admin/claims/${encodeURIComponent(claimId)}/proofs/${encodeURIComponent(proofId)}`;
}
