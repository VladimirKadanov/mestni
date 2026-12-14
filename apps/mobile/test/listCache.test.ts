import { describe, expect, it } from 'vitest';
import { sortLists, withListId, withMembership, withoutVenue } from '@/lib/listCache';
import type { UserList } from '@/lib/types';

const list = (id: string, kind: UserList['kind'], itemCount: number, extra: Partial<UserList> = {}): UserList => ({
  id,
  kind,
  name: kind === 'custom' ? id : null,
  itemCount,
  createdAt: '2026-12-01T10:00:00Z',
  ...extra,
});

describe('withMembership', () => {
  const lists = [list('w', 'want_to_visit', 2, { containsVenue: false }), list('f', 'favorites', 0, { containsVenue: false })];

  it('adds to the count and ticks the list', () => {
    const out = withMembership(lists, 'f', true, false);
    expect(out[1]).toMatchObject({ itemCount: 1, containsVenue: true });
    expect(out[0]).toBe(lists[0]);
  });

  it('takes away on removal and never goes below zero', () => {
    expect(withMembership(lists, 'w', false, true)[0]).toMatchObject({ itemCount: 1, containsVenue: false });
    expect(withMembership(lists, 'f', false, true)[1]!.itemCount).toBe(0);
  });

  it('does not count twice when nothing changes', () => {
    expect(withMembership(lists, 'w', false, false)[0]!.itemCount).toBe(2);
  });

  it('leaves containsVenue out where the server did not send it', () => {
    const out = withMembership([list('c', 'custom', 1)], 'c', true, false);
    expect(out[0]).toEqual(list('c', 'custom', 2));
  });
});

describe('withListId', () => {
  it('adds once and removes', () => {
    expect(withListId(['a'], 'b', true)).toEqual(['a', 'b']);
    expect(withListId(['a', 'b'], 'b', true)).toEqual(['a', 'b']);
    expect(withListId(['a', 'b'], 'a', false)).toEqual(['b']);
    expect(withListId(undefined, 'a', true)).toEqual(['a']);
  });
});

describe('withoutVenue', () => {
  it('drops the venue from every page', () => {
    const data = { pages: [{ items: [{ id: '1' }, { id: '2' }], nextCursor: 'x' }, { items: [{ id: '3' }], nextCursor: null }], pageParams: [null, 'x'] };
    const out = withoutVenue(data, '2')!;
    expect(out.pages.map((p) => p.items.map((v) => v.id))).toEqual([['1'], ['3']]);
    expect(out.pages[0]!.nextCursor).toBe('x');
    expect(withoutVenue(undefined, '1')).toBeUndefined();
  });
});

describe('sortLists', () => {
  it('puts Want to visit, then Favorites, then own lists by age', () => {
    const out = sortLists([
      list('b', 'custom', 0, { createdAt: '2026-12-03T00:00:00Z' }),
      list('f', 'favorites', 0),
      list('a', 'custom', 0, { createdAt: '2026-12-02T00:00:00Z' }),
      list('w', 'want_to_visit', 0),
    ]);
    expect(out.map((l) => l.id)).toEqual(['w', 'f', 'a', 'b']);
  });
});
