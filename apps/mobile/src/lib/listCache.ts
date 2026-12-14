/**
 * Keeping cached lists right when a venue goes in or out of a list, before
 * the server answers (optimistic updates). Plain TypeScript, unit-tested.
 */
import type { InfiniteData } from '@tanstack/react-query';
import type { UserList } from './types';

/**
 * Lists after the venue went in (`inList`) or out of `listId`. `wasIn` says
 * whether it was there before, so a repeated tap never counts twice.
 * `containsVenue` is only touched where the server sent it (a venue sheet).
 */
export function withMembership(lists: UserList[], listId: string, inList: boolean, wasIn: boolean): UserList[] {
  const delta = inList === wasIn ? 0 : inList ? 1 : -1;
  return lists.map((l) =>
    l.id !== listId
      ? l
      : {
          ...l,
          itemCount: Math.max(0, l.itemCount + delta),
          ...(l.containsVenue !== undefined ? { containsVenue: inList } : {}),
        },
  );
}

/** A venue's `myListIds` after it went in or out of `listId` (order kept, no duplicates). */
export function withListId(ids: readonly string[] | undefined, listId: string, inList: boolean): string[] {
  const rest = (ids ?? []).filter((id) => id !== listId);
  return inList ? [...rest, listId] : rest;
}

/** A paged list of venues without one venue (removed from the list screen). */
export function withoutVenue<T extends { id: string }, P extends { items: T[] }>(
  data: InfiniteData<P> | undefined,
  venueId: string,
): InfiniteData<P> | undefined {
  if (!data) return data;
  return { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.filter((v) => v.id !== venueId) })) };
}

/** Default lists first (Want to visit, then Favorites), then own lists in the order they were made. */
export function sortLists(lists: UserList[]): UserList[] {
  const rank = (l: UserList) => (l.kind === 'want_to_visit' ? 0 : l.kind === 'favorites' ? 1 : 2);
  return [...lists].sort((a, b) => rank(a) - rank(b) || a.createdAt.localeCompare(b.createdAt));
}
