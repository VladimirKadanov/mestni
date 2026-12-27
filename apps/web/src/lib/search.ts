import { one } from './routes';

export const SORTS = ['relevance', 'top', 'reviews', 'newest', 'distance'] as const;
export type Sort = (typeof SORTS)[number];
export const RADII = [1000, 3000, 5000, 10000] as const;

export interface SearchParams {
  q?: string;
  cuisine?: string;
  sort?: Sort;
  near?: { lat: number; lng: number; radiusM: number };
  cursor?: string;
}

type Raw = Record<string, string | string[] | undefined>;

/** The search page's address, checked: anything the API would refuse is dropped, not passed on. */
export function readSearch(raw: Raw): SearchParams {
  const out: SearchParams = {};
  const q = one(raw.q)?.slice(0, 100);
  if (q) out.q = q;
  const cuisine = one(raw.cuisine);
  if (cuisine) out.cuisine = cuisine;
  const cursor = one(raw.cursor);
  if (cursor) out.cursor = cursor;

  const lat = Number(one(raw.lat) ?? NaN);
  const lng = Number(one(raw.lng) ?? NaN);
  if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    const r = Number(one(raw.radius));
    out.near = { lat, lng, radiusM: RADII.find((x) => x === r) ?? 3000 };
  }

  const sort = SORTS.find((s) => s === one(raw.sort));
  // "Best match" needs words to match, "distance" a place to measure from.
  if (sort && (sort !== 'relevance' || out.q) && (sort !== 'distance' || out.near)) out.sort = sort;
  return out;
}

/** The sorts that make sense for this search. */
export function sortsFor(s: SearchParams): Sort[] {
  return SORTS.filter((x) => (x !== 'relevance' || s.q) && (x !== 'distance' || s.near));
}

/** What the API sorts by when the address doesn't say. */
export function effectiveSort(s: SearchParams): Sort {
  return s.sort ?? (s.q ? 'relevance' : s.near ? 'distance' : 'top');
}
