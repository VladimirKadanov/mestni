import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, call } from './api';
import { meQueryKey } from './auth';
import { venueKey } from './queries';
import type { OfferDraft } from './revenue';
import type { ReservationInput, ReservationSettings } from './types';

// ------------------------------------------------------------------ visitors

/** One paying venue for the city, picked by the server at random. A new one on each visit, not on each render. */
export function useHighlight(city: string, cuisine: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ['highlights', city, cuisine],
    queryFn: () =>
      call(api.GET('/v1/highlights', { params: { query: { city, limit: 1, ...(cuisine ? { cuisine } : {}) } } })).then(
        (r) => r.items[0] ?? null,
      ),
    enabled,
    staleTime: 5 * 60_000,
    // An ad is never worth an error or a retry.
    retry: false,
  });
}

export function useCityOffers(city: string) {
  return useInfiniteQuery({
    queryKey: ['offers', city],
    queryFn: ({ pageParam }) =>
      call(api.GET('/v1/offers', { params: { query: { city, limit: 20, ...(pageParam ? { cursor: pageParam } : {}) } } })),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 60_000,
  });
}

/** Under the profile key, so signing out drops it. */
const myReservationsKey = [...meQueryKey, 'reservations'] as const;
export type ReservationScope = 'upcoming' | 'past';

export function useMyReservations(scope: ReservationScope) {
  return useQuery({
    queryKey: [...myReservationsKey, scope],
    queryFn: () => call(api.GET('/v1/me/reservations', { params: { query: { scope } } })).then((r) => r.items),
  });
}

export function useCreateReservation(venueId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ReservationInput) =>
      call(api.POST('/v1/venues/{venueId}/reservations', { params: { path: { venueId } }, body })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: myReservationsKey }),
    // The venue may have changed its rules since the page was loaded.
    onError: () => void qc.invalidateQueries({ queryKey: venueKey(venueId), exact: true }),
  });
}

export function useCancelReservation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reservationId: string) =>
      call(api.POST('/v1/me/reservations/{reservationId}/cancel', { params: { path: { reservationId } } })),
    onSettled: () => void qc.invalidateQueries({ queryKey: myReservationsKey }),
  });
}

// ------------------------------------------------------------------ owners

/** Under the profile key: it holds guests' names and phones, so signing out drops it. */
const manageKey = (venueId: string) => [...meQueryKey, 'manage', venueId] as const;

export function useVenueManagement(venueId: string) {
  return useQuery({
    queryKey: [...manageKey(venueId), 'overview'],
    queryFn: () => call(api.GET('/v1/venues/{venueId}/manage', { params: { path: { venueId } } })),
  });
}

export function useVenueStats(venueId: string, days: number) {
  return useQuery({
    queryKey: [...manageKey(venueId), 'stats', days],
    queryFn: () => call(api.GET('/v1/venues/{venueId}/stats', { params: { path: { venueId }, query: { days } } })),
  });
}

/** After an owner changes something: their screens, the venue page and the city's offers. */
function useAfterManaging(venueId: string) {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: manageKey(venueId) });
    void qc.invalidateQueries({ queryKey: venueKey(venueId), exact: true });
    void qc.invalidateQueries({ queryKey: ['offers'] });
  };
}

export function useSaveOffer(venueId: string) {
  const after = useAfterManaging(venueId);
  return useMutation({
    mutationFn: (input: { create: OfferDraft } | { offerId: string; patch: Partial<OfferDraft> }) =>
      'create' in input
        ? call(api.POST('/v1/venues/{venueId}/offers', { params: { path: { venueId } }, body: input.create }))
        : call(api.PATCH('/v1/offers/{offerId}', { params: { path: { offerId: input.offerId } }, body: input.patch })),
    onSuccess: after,
  });
}

export function useDeleteOffer(venueId: string) {
  const after = useAfterManaging(venueId);
  return useMutation({
    mutationFn: (offerId: string) => call(api.DELETE('/v1/offers/{offerId}', { params: { path: { offerId } } })),
    onSettled: after,
  });
}

/** Administrators only: hide an offer (the owners are emailed `explanation`), or show it again (null). */
export function useModerateOffer(venueId: string) {
  const after = useAfterManaging(venueId);
  return useMutation({
    mutationFn: ({ offerId, explanation }: { offerId: string; explanation: string | null }) =>
      explanation == null
        ? call(api.POST('/v1/admin/offers/{offerId}/restore', { params: { path: { offerId } } }))
        : call(api.POST('/v1/admin/offers/{offerId}/hide', { params: { path: { offerId } }, body: { explanation } })),
    onSettled: after,
  });
}

export function useSaveReservationSettings(venueId: string) {
  const after = useAfterManaging(venueId);
  return useMutation({
    mutationFn: (body: ReservationSettings) =>
      call(api.PUT('/v1/venues/{venueId}/reservation-settings', { params: { path: { venueId } }, body })),
    onSuccess: after,
  });
}

export function useVenueReservations(venueId: string, scope: ReservationScope, enabled: boolean) {
  return useQuery({
    queryKey: [...manageKey(venueId), 'reservations', scope],
    queryFn: () =>
      call(api.GET('/v1/venues/{venueId}/reservations', { params: { path: { venueId }, query: { scope } } })).then(
        (r) => r.items,
      ),
    enabled,
  });
}

export function useAnswerReservation(venueId: string) {
  const after = useAfterManaging(venueId);
  return useMutation({
    mutationFn: ({ reservationId, confirm, note }: { reservationId: string; confirm: boolean; note: string }) => {
      const request = { params: { path: { reservationId } }, body: note ? { note } : {} };
      return confirm
        ? call(api.POST('/v1/reservations/{reservationId}/confirm', request))
        : call(api.POST('/v1/reservations/{reservationId}/decline', request));
    },
    onSettled: after,
  });
}

export function useOwnerPhotosChanged(venueId: string) {
  return useAfterManaging(venueId);
}

export function useDeleteOwnerPhoto(venueId: string) {
  const after = useAfterManaging(venueId);
  return useMutation({
    mutationFn: (photoId: string) =>
      call(api.DELETE('/v1/venues/{venueId}/owner-photos/{photoId}', { params: { path: { venueId, photoId } } })),
    onSettled: after,
  });
}

// ------------------------------------------------------------------ administration

const adminPlansKey = ['admin', 'plans'] as const;
const adminInvoicesKey = ['admin', 'invoice-requests'] as const;

export function useAdminPlans(venueId?: string) {
  return useQuery({
    queryKey: [...adminPlansKey, venueId ?? null],
    queryFn: () => call(api.GET('/v1/admin/plans', { params: { query: venueId ? { venueId } : {} } })).then((r) => r.items),
  });
}

export function useAdminInvoiceRequests() {
  return useQuery({
    queryKey: adminInvoicesKey,
    queryFn: () => call(api.GET('/v1/admin/invoice-requests')).then((r) => r.items),
  });
}

function useAfterPlanChange() {
  const qc = useQueryClient();
  return (venueId?: string) => {
    void qc.invalidateQueries({ queryKey: adminPlansKey });
    void qc.invalidateQueries({ queryKey: adminInvoicesKey });
    void qc.invalidateQueries({ queryKey: ['highlights'] });
    void qc.invalidateQueries({ queryKey: ['offers'] });
    if (!venueId) return;
    void qc.invalidateQueries({ queryKey: manageKey(venueId) });
    void qc.invalidateQueries({ queryKey: venueKey(venueId), exact: true });
  };
}

export function useCreatePlan(venueId: string) {
  const after = useAfterPlanChange();
  return useMutation({
    mutationFn: (body: {
      startsOn: string;
      endsOn: string;
      includesHighlight: boolean;
      source: 'invoice' | 'trial';
      note?: string;
      invoiceRequestId?: string;
    }) => call(api.POST('/v1/admin/venues/{venueId}/plans', { params: { path: { venueId } }, body })),
    onSettled: () => after(venueId),
  });
}

export function useEndPlan() {
  const after = useAfterPlanChange();
  return useMutation({
    mutationFn: ({ planId }: { planId: string; venueId: string }) =>
      call(api.POST('/v1/admin/plans/{planId}/end', { params: { path: { planId } } })),
    onSettled: (_d, _e, input) => after(input.venueId),
  });
}

export function useDismissInvoiceRequest() {
  const after = useAfterPlanChange();
  return useMutation({
    mutationFn: ({ requestId, note }: { requestId: string; note: string }) =>
      call(api.POST('/v1/admin/invoice-requests/{requestId}/dismiss', { params: { path: { requestId } }, body: { note } })),
    onSettled: () => after(),
  });
}
