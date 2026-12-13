// Duplicate handling. OSM often has the same place twice: a point for the
// entrance and the building outline both tagged amenity=restaurant, or an old
// point nobody deleted next to a newer one. Same name (after folding Cyrillic
// and Latin spellings) within DUPLICATE_RADIUS_M is treated as one venue.

import type { VenueCandidate } from './normalize.js';

export const DUPLICATE_RADIUS_M = 75;
/** A name seen at this many separate places is a chain, brand tag or not. */
export const CHAIN_MIN_LOCATIONS = 4;

/** JS twin of the SQL `bg_translit` function (migrations/0001_init.sql). */
export function bgTranslit(input: string): string {
  const pairs: [string, string][] = [
    ['щ', 'sht'], ['ж', 'zh'], ['ц', 'ts'], ['ч', 'ch'], ['ш', 'sh'],
    ['ю', 'yu'], ['я', 'ya'], ['ё', 'yo'], ['э', 'e'],
  ];
  let s = input.toLowerCase();
  for (const [from, to] of pairs) s = s.replaceAll(from, to);
  return translate(s, 'абвгдезийклмнопрстуфхъьы', 'abvgdeziyklmnoprstufhayi');
}

/** JS twin of the SQL `search_key` function. */
export function searchKey(input: string): string {
  let s = bgTranslit(input);
  const pairs: [string, string][] = [
    ['sht', 's'], ['zh', 'z'], ['ts', 'c'], ['ch', 'c'], ['sh', 's'],
    ['yu', 'u'], ['ya', 'a'], ['ph', 'f'], ['ck', 'k'],
  ];
  for (const [from, to] of pairs) s = s.replaceAll(from, to);
  s = translate(s, 'yjwqxáàâäãåéèêëíìîïóòôöõúùûüñç', 'iivkkaaaaaaeeeeiiiiooooouuuunc');
  return s.replace(/[^a-z0-9]+/g, ' ').trim();
}

function translate(s: string, from: string, to: string): string {
  const f = [...from];
  const t = [...to];
  return [...s].map((c) => {
    const i = f.indexOf(c);
    return i === -1 ? c : (t[i] ?? '');
  }).join('');
}

/** Name key for duplicate checks: search key without generic words like "ресторант". */
export function nameKey(name: string): string {
  const generic = new Set([
    'restorant', 'restaurant', 'mehana', 'kafe', 'cafe', 'caffe', 'bar', 'pab', 'pub', 'bistro',
    'piceria', 'pizzeria', 'sladkarnica', 'pekarna', 'taverna', 'kafene', 'na', 'the', 'i', 'and',
  ]);
  const words = searchKey(name).split(' ').filter((w) => w && !generic.has(w));
  return words.length ? words.join(' ') : searchKey(name);
}

export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export interface DedupResult {
  venues: VenueCandidate[];
  /** Dropped duplicates, with the OSM object they were merged into. */
  merged: { dropped: string; keptAs: string; name: string }[];
}

/** OSM ref ("node/123") -> review count, for venues already in the database. */
export type ExistingVenues = Map<string, number>;

export function dedupe(candidates: VenueCandidate[], existing: ExistingVenues = new Map()): DedupResult {
  // Keeper order: the record with the most reviews, then one already in the
  // database, then the richest. Sticky across runs, so a venue's reviews never
  // end up on a closed twin.
  const priority = (v: VenueCandidate) => {
    const reviews = existing.get(ref(v));
    return reviews === undefined ? -1 : reviews;
  };
  const byKey = new Map<string, VenueCandidate[]>();
  for (const c of candidates) {
    const k = nameKey(c.name);
    const list = byKey.get(k);
    if (list) list.push(c);
    else byKey.set(k, [c]);
  }

  const venues: VenueCandidate[] = [];
  const merged: DedupResult['merged'] = [];
  for (const group of byKey.values()) {
    const sorted = [...group].sort(
      (a, b) => priority(b) - priority(a) || richness(b) - richness(a) || ref(a).localeCompare(ref(b)),
    );
    const kept: VenueCandidate[] = [];
    for (const c of sorted) {
      const twin = kept.find((k) => distanceM(k, c) <= DUPLICATE_RADIUS_M);
      if (twin) {
        fillGaps(twin, c);
        merged.push({ dropped: ref(c), keptAs: ref(twin), name: c.name });
      } else {
        kept.push({ ...c, cuisines: [...c.cuisines] });
      }
    }
    // Same name at many places: a chain even without a brand tag.
    if (kept.length >= CHAIN_MIN_LOCATIONS) kept.forEach((k) => (k.isChain = true));
    venues.push(...kept);
  }
  venues.sort((a, b) => ref(a).localeCompare(ref(b)));
  return { venues, merged };
}

export function ref(v: { osmType: string; osmId: number }): string {
  return `${v.osmType}/${v.osmId}`;
}

function richness(v: VenueCandidate): number {
  return (
    Object.keys(v.tags).length +
    (v.address ? 3 : 0) +
    (v.openingHours ? 3 : 0) +
    (v.website ? 2 : 0) +
    (v.phone ? 2 : 0) +
    (v.cuisines.length ? 2 : 0)
  );
}

function fillGaps(into: VenueCandidate, from: VenueCandidate) {
  into.nameLatin ??= from.nameLatin;
  into.address ??= from.address;
  into.phone ??= from.phone;
  into.website ??= from.website;
  into.openingHours ??= from.openingHours;
  for (const c of from.cuisines) if (!into.cuisines.includes(c)) into.cuisines.push(c);
  into.cuisines.sort();
  into.isChain ||= from.isChain;
}
