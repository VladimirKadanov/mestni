import 'server-only';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ApiError } from '@/lib/errors';
import type { City, CuisineWithCount, VenueDetail } from '@/lib/types';
import { publicCall, viewerCall } from './api';
import { CITY_COOKIE } from './city';
import { isUuid } from './routes';

/** Small answers that rarely change, kept in memory so every page doesn't ask again. */
function remember<T>(ttlMs: number, load: (key: string) => Promise<T>): (key: string) => Promise<T> {
  const kept = new Map<string, { until: number; value: Promise<T> }>();
  return (key) => {
    const hit = kept.get(key);
    if (hit && hit.until > Date.now()) return hit.value;
    const value = load(key);
    kept.set(key, { until: Date.now() + ttlMs, value });
    value.catch(() => kept.delete(key));
    return value;
  };
}

const TEN_MINUTES = 10 * 60_000;

const cities = remember(TEN_MINUTES, () => publicCall((api) => api.GET('/v1/cities')).then((r) => r.items));
export const getCities = (): Promise<City[]> => cities('');

const cuisines = remember(TEN_MINUTES, (city) =>
  publicCall((api) => api.GET('/v1/cuisines', { params: { query: { city } } })).then((r) => r.items),
);
/** Cuisines with how many venues each has in the city. The city must come from `getCities`. */
export const getCuisines = (city: City): Promise<CuisineWithCount[]> => cuisines(city.slug);

export async function findCity(slug: string | undefined): Promise<City | null> {
  return (await getCities()).find((c) => c.slug === slug) ?? null;
}

/** The city for pages without one in the address: the one the visitor chose last, else Sofia, else the first. */
export async function defaultCity(): Promise<City> {
  const all = await getCities();
  const chosen = (await cookies()).get(CITY_COOKIE)?.value;
  const city = all.find((c) => c.slug === chosen) ?? all.find((c) => c.slug === 'sofia') ?? all[0];
  if (!city) notFound();
  return city;
}

/** The venue as this visitor may see it, or null: unknown, or hidden from the guide. */
export const findVenue = cache(async (id: string): Promise<VenueDetail | null> => {
  if (!isUuid(id)) return null;
  try {
    return await viewerCall((api) => api.GET('/v1/venues/{venueId}', { params: { path: { venueId: id } } }));
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
});

export async function getVenue(id: string): Promise<VenueDetail> {
  return (await findVenue(id)) ?? notFound();
}
