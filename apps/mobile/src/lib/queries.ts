import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, call } from './api';
import { meQueryKey } from './auth';
import type { ReportReason, Review, VenueDetail } from './types';

const PAGE = 20;

/** Reference data changes rarely: keep it for the whole session. */
export function useCities() {
  return useQuery({
    queryKey: ['cities'],
    queryFn: () => call(api.GET('/v1/cities')).then((r) => r.items),
    staleTime: Infinity,
  });
}

/**
 * All cuisines; with `city`, each has `venueCount` for that city (see
 * `cuisineChips` for hiding the empty ones). Counts change slowly: keep them
 * for ten minutes.
 */
export function useCuisines(city?: string | null) {
  return useQuery({
    queryKey: ['cuisines', city ?? null],
    queryFn: () => call(api.GET('/v1/cuisines', { params: { query: city ? { city } : {} } })).then((r) => r.items),
    staleTime: city ? 10 * 60_000 : Infinity,
  });
}

export interface VenueSearch {
  q?: string;
  city?: string;
  cuisine?: string;
  /** With `lng`: only venues within `radiusM` (default 3000) of this point, each with `distanceM`. */
  lat?: number;
  lng?: number;
  radiusM?: number;
  sort?: 'relevance' | 'top' | 'distance' | 'reviews' | 'newest';
}

export function useVenueSearch(params: VenueSearch, enabled = true) {
  return useInfiniteQuery({
    queryKey: ['venues', params],
    queryFn: ({ pageParam }) =>
      call(
        api.GET('/v1/venues', {
          params: { query: { ...params, limit: PAGE, ...(pageParam ? { cursor: pageParam } : {}) } },
        }),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled,
    staleTime: 30_000,
  });
}

export const venueKey = (id: string) => ['venue', id] as const;

export function useVenue(id: string) {
  return useQuery({
    queryKey: venueKey(id),
    queryFn: () => call(api.GET('/v1/venues/{venueId}', { params: { path: { venueId: id } } })),
  });
}

export function useVenueReviews(id: string) {
  return useInfiniteQuery({
    queryKey: ['venue', id, 'reviews'],
    queryFn: ({ pageParam }) =>
      call(
        api.GET('/v1/venues/{venueId}/reviews', {
          params: { path: { venueId: id }, query: { limit: PAGE, ...(pageParam ? { cursor: pageParam } : {}) } },
        }),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
}

export function useMyReviews(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: ['me', 'reviews'],
    queryFn: ({ pageParam }) =>
      call(api.GET('/v1/me/reviews', { params: { query: { limit: PAGE, ...(pageParam ? { cursor: pageParam } : {}) } } })),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled,
  });
}

/**
 * After a review changes, the venue's score, count and lists change too.
 * The server recomputes the score, so refetch rather than guess.
 */
function useInvalidateAfterReview() {
  const qc = useQueryClient();
  return (venueId: string) => {
    void qc.invalidateQueries({ queryKey: ['venue', venueId] });
    void qc.invalidateQueries({ queryKey: ['venues'] });
    void qc.invalidateQueries({ queryKey: meQueryKey });
  };
}

export interface ReviewDraft {
  rating: number;
  body: string;
  visitedOn: string;
}

export function useSaveReview(venue: Pick<VenueDetail, 'id'>, existing: Review | null) {
  const invalidate = useInvalidateAfterReview();
  return useMutation({
    mutationFn: (draft: ReviewDraft) =>
      existing
        ? call(api.PATCH('/v1/reviews/{reviewId}', { params: { path: { reviewId: existing.id } }, body: draft }))
        : call(api.POST('/v1/venues/{venueId}/reviews', { params: { path: { venueId: venue.id } }, body: draft })),
    onSuccess: () => invalidate(venue.id),
  });
}

export function useDeleteReview(venueId: string) {
  const invalidate = useInvalidateAfterReview();
  return useMutation({
    mutationFn: (reviewId: string) =>
      call(api.DELETE('/v1/reviews/{reviewId}', { params: { path: { reviewId } } })),
    onSuccess: () => invalidate(venueId),
  });
}

export function useReportReview() {
  return useMutation({
    mutationFn: (input: { reviewId: string; reason: ReportReason; note?: string }) =>
      call(
        api.POST('/v1/reviews/{reviewId}/reports', {
          params: { path: { reviewId: input.reviewId } },
          body: { reason: input.reason, ...(input.note ? { note: input.note } : {}) },
        }),
      ),
  });
}

export function useUpdateDisplayName() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (displayName: string) => call(api.PATCH('/v1/me', { body: { displayName } })),
    onSuccess: (me) => qc.setQueryData(meQueryKey, me),
  });
}
