// One OSM element -> one venue candidate in our shape.

import type { OsmCity } from './cities.js';
import { mapCuisines } from './cuisines.js';
import type { OverpassElement } from './overpass.js';
import { type VenueType, venueTypeOf } from './venue-types.js';

export interface VenueCandidate {
  osmType: 'node' | 'way' | 'relation';
  osmId: number;
  type: VenueType;
  name: string;
  nameLatin: string | null;
  address: string | null;
  phone: string | null;
  website: string | null;
  openingHours: string | null;
  lat: number;
  lng: number;
  cuisines: string[];
  unmappedCuisines: string[];
  /** Chain / franchise (brand tag present). Kept, but never shortlisted. */
  isChain: boolean;
  tags: Record<string, string>;
  /** Last edit of the OSM object (ISO), if known. */
  osmTimestamp: string | null;
}

export type SkipReason = 'not_a_venue' | 'no_name' | 'no_location' | 'closed' | 'outside_city';

const CYRILLIC = /[Ѐ-ӿ]/;
const LATIN = /[A-Za-z]/;

export function isCyrillic(s: string): boolean {
  return CYRILLIC.test(s);
}

export function normalizeElement(
  el: OverpassElement,
  city: OsmCity,
  now = new Date(),
): { venue: VenueCandidate } | { skip: SkipReason } {
  const tags = el.tags ?? {};
  const type = venueTypeOf(tags);
  if (!type) return { skip: 'not_a_venue' };

  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  if (lat === undefined || lng === undefined) return { skip: 'no_location' };
  const [s, w, n, e] = city.bbox;
  if (lat < s || lat > n || lng < w || lng > e) return { skip: 'outside_city' };

  if (isClosed(tags, now)) return { skip: 'closed' };

  const name = clean(tags.name) ?? clean(tags['name:bg']);
  if (!name) return { skip: 'no_name' };

  const { slugs, unmapped } = mapCuisines(tags, type);
  return {
    venue: {
      osmType: el.type,
      osmId: el.id,
      type,
      name: name.slice(0, 200),
      nameLatin: latinName(name, tags),
      address: address(tags, city),
      phone: firstValue(tags.phone ?? tags['contact:phone']),
      website: website(tags.website ?? tags['contact:website'] ?? tags.url),
      openingHours: clean(tags.opening_hours)?.slice(0, 500) ?? null,
      lat,
      lng,
      cuisines: slugs,
      unmappedCuisines: unmapped,
      isChain: Boolean(tags.brand || tags['brand:wikidata']),
      tags,
      osmTimestamp: el.timestamp ?? null,
    },
  };
}

/**
 * Latin-script name for venues whose `name` is Cyrillic. OSM's own Latin
 * names win (name:en, name:bg-Latn, int_name, name:latin); otherwise null,
 * because search already covers the automatic transliteration.
 * A name that is already Latin needs no second name.
 */
function latinName(name: string, tags: Record<string, string>): string | null {
  if (!isCyrillic(name)) return null;
  for (const key of ['name:en', 'name:bg-Latn', 'int_name', 'name:latin']) {
    const v = clean(tags[key]);
    if (v && LATIN.test(v) && !isCyrillic(v) && v !== name) return v.slice(0, 200);
  }
  return null;
}

function address(tags: Record<string, string>, city: OsmCity): string | null {
  const street = clean(tags['addr:street']) ?? clean(tags['addr:place']);
  if (!street) return clean(tags['addr:full']) ?? null;
  const number = clean(tags['addr:housenumber']);
  return `${street}${number ? ` ${number}` : ''}, ${city.addressSuffix}`;
}

function website(raw: string | undefined): string | null {
  const v = firstValue(raw);
  if (!v) return null;
  const url = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(url);
    if (!u.hostname.includes('.')) return null;
    return u.toString().slice(0, 500);
  } catch {
    return null;
  }
}

function firstValue(raw: string | undefined): string | null {
  return clean(raw?.split(';')[0]) ?? null;
}

function clean(v: string | undefined): string | undefined {
  const t = v?.replace(/\s+/g, ' ').trim();
  return t ? t : undefined;
}

/** Signs in the tags that the place no longer trades. */
function isClosed(tags: Record<string, string>, now: Date): boolean {
  if (tags.disused === 'yes' || tags.abandoned === 'yes') return true;
  const oh = tags.opening_hours?.trim().toLowerCase();
  if (oh === 'closed' || oh === 'off') return true;
  const end = tags.end_date;
  if (end && /^\d{4}(-\d{2}(-\d{2})?)?$/.test(end) && new Date(end) <= now) return true;
  return false;
}
