import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, call } from './api';
import { errorCode } from './errors';
import { meQueryKey } from './auth';
import { withListId, withMembership, withoutVenue } from './listCache';
import type { ListVenue, ReportReason, Review, UserList, VenueDetail } from './types';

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
export function useInvalidateAfterReview() {
  const qc = useQueryClient();
  return (venueId: string) => {
    // Venue page, its reviews and photos; summaries elsewhere carry coverPhoto and scores.
    void qc.invalidateQueries({ queryKey: ['venue', venueId] });
    void qc.invalidateQueries({ queryKey: ['venues'] });
    void qc.invalidateQueries({ queryKey: ['rankings'] });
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
    // There is one we don't know of (an earlier try whose answer got lost): load it, then saving edits it.
    onError: (err) => {
      if (errorCode(err) === 'review_exists') invalidate(venue.id);
    },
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

// ------------------------------------------------------------------ photos

export function useVenuePhotos(venueId: string, enabled = true, pageSize = PAGE) {
  return useInfiniteQuery({
    queryKey: ['venue', venueId, 'photos', pageSize],
    queryFn: ({ pageParam }) =>
      call(
        api.GET('/v1/venues/{venueId}/photos', {
          params: { path: { venueId }, query: { limit: pageSize, ...(pageParam ? { cursor: pageParam } : {}) } },
        }),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled,
  });
}

export function deletePhoto(photoId: string) {
  return call(api.DELETE('/v1/photos/{photoId}', { params: { path: { photoId } } }));
}

// ------------------------------------------------------------------ rankings

export function useRankings(city: string, cuisine: string | null) {
  return useQuery({
    queryKey: ['rankings', city, cuisine],
    queryFn: () =>
      call(api.GET('/v1/rankings', { params: { query: { city, limit: 50, ...(cuisine ? { cuisine } : {}) } } })).then(
        (r) => r.items,
      ),
    staleTime: 60_000,
  });
}

// ------------------------------------------------------------------ lists

/** Everything about lists sits under the profile key, so signing out drops it. */
export const listsKey = [...meQueryKey, 'lists'] as const;
const venueListsKey = (venueId: string) => [...listsKey, 'for-venue', venueId] as const;
const listVenuesKey = (listId: string) => [...listsKey, 'venues', listId] as const;
const MEMBERSHIP = ['list-membership'] as const;

/** The person's lists; with `venueId`, each says whether it holds that venue. */
export function useMyLists(enabled: boolean, venueId?: string) {
  return useQuery({
    queryKey: venueId ? venueListsKey(venueId) : listsKey,
    queryFn: () =>
      call(api.GET('/v1/me/lists', { params: { query: venueId ? { venueId } : {} } })).then((r) => r.items),
    enabled,
  });
}

export function useListVenues(listId: string, enabled = true) {
  return useInfiniteQuery({
    queryKey: listVenuesKey(listId),
    queryFn: ({ pageParam }) =>
      call(
        api.GET('/v1/me/lists/{listId}/venues', {
          params: { path: { listId }, query: { limit: PAGE, ...(pageParam ? { cursor: pageParam } : {}) } },
        }),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled,
  });
}

type ListsPage = { items: ListVenue[]; nextCursor: string | null };

/**
 * Put a venue in a list or take it out, showing the change at once and
 * undoing it if the server says no. Venue page (`myListIds`), list counts
 * and list contents all follow.
 */
export function useSetListMembership() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: MEMBERSHIP,
    mutationFn: ({ venueId, listId, inList }: { venueId: string; listId: string; inList: boolean }) =>
      inList
        ? call(api.PUT('/v1/me/lists/{listId}/venues/{venueId}', { params: { path: { listId, venueId } } }))
        : call(api.DELETE('/v1/me/lists/{listId}/venues/{venueId}', { params: { path: { listId, venueId } } })),
    onMutate: async ({ venueId, listId, inList }) => {
      await Promise.all([
        qc.cancelQueries({ queryKey: venueKey(venueId), exact: true }),
        qc.cancelQueries({ queryKey: listsKey }),
      ]);
      const venue = qc.getQueryData<VenueDetail>(venueKey(venueId));
      const forVenue = qc.getQueryData<UserList[]>(venueListsKey(venueId));
      const all = qc.getQueryData<UserList[]>(listsKey);
      const contents = qc.getQueryData<{ pages: ListsPage[]; pageParams: unknown[] }>(listVenuesKey(listId));
      const wasIn =
        forVenue?.find((l) => l.id === listId)?.containsVenue ?? venue?.myListIds?.includes(listId) ?? !inList;

      if (venue) qc.setQueryData<VenueDetail>(venueKey(venueId), { ...venue, myListIds: withListId(venue.myListIds, listId, inList) });
      if (forVenue) qc.setQueryData(venueListsKey(venueId), withMembership(forVenue, listId, inList, wasIn));
      if (all) qc.setQueryData(listsKey, withMembership(all, listId, inList, wasIn));
      if (contents && !inList) qc.setQueryData(listVenuesKey(listId), withoutVenue(contents, venueId));
      return { venue, forVenue, all, contents };
    },
    onError: (_err, { venueId, listId }, snap) => {
      if (!snap) return;
      if (snap.venue) qc.setQueryData(venueKey(venueId), snap.venue);
      if (snap.forVenue) qc.setQueryData(venueListsKey(venueId), snap.forVenue);
      if (snap.all) qc.setQueryData(listsKey, snap.all);
      if (snap.contents) qc.setQueryData(listVenuesKey(listId), snap.contents);
    },
    onSettled: (_data, _err, { venueId }) => {
      // Refetch only after the last of several quick taps, so an early answer
      // doesn't overwrite a later optimistic change.
      if (qc.isMutating({ mutationKey: MEMBERSHIP }) > 1) return;
      void qc.invalidateQueries({ queryKey: listsKey });
      void qc.invalidateQueries({ queryKey: venueKey(venueId), exact: true });
    },
  });
}

export function useCreateList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => call(api.POST('/v1/me/lists', { body: { name } })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: listsKey }),
  });
}

export function useRenameList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ listId, name }: { listId: string; name: string }) =>
      call(api.PATCH('/v1/me/lists/{listId}', { params: { path: { listId } }, body: { name } })),
    onSuccess: (list) => {
      qc.setQueryData<UserList[]>(listsKey, (old) => old?.map((l) => (l.id === list.id ? { ...l, name: list.name } : l)));
      void qc.invalidateQueries({ queryKey: listsKey });
    },
  });
}

export function useDeleteList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (listId: string) => call(api.DELETE('/v1/me/lists/{listId}', { params: { path: { listId } } })),
    onSuccess: (_d, listId) => {
      qc.setQueryData<UserList[]>(listsKey, (old) => old?.filter((l) => l.id !== listId));
      qc.removeQueries({ queryKey: listVenuesKey(listId) });
      // Not the deleted list's venues: the screen showing them is closing and would get a 404.
      void qc.invalidateQueries({ queryKey: listsKey, predicate: (q) => !q.queryKey.includes(listId) });
      // Venue pages may still name the list in myListIds.
      void qc.invalidateQueries({ queryKey: ['venue'] });
    },
  });
}
