// Ranks imported venues to pick a launch shortlist for manual verification.
//
// There are no reviews yet, so the score measures how well documented and how
// likely to be real, open and notable a place is in OSM: a Wikidata entry,
// website, opening hours, cuisine, a recent survey, how much detail mappers
// added, and closeness to the centre. Chains are never shortlisted, and no
// single cuisine may take more than MAX_CUISINE_SHARE of the list.
// It is a starting order for a person to check, not a quality rating.

import type { OsmCity } from './cities.js';
import { distanceM } from './dedup.js';
import type { VenueCandidate } from './normalize.js';
import type { VenueType } from './venue-types.js';

export const DEFAULT_SHORTLIST_SIZE = 250;
export const MAX_CUISINE_SHARE = 0.15;

const TYPE_POINTS: Record<VenueType, number> = {
  restaurant: 12,
  cafe: 6,
  pub: 6,
  biergarten: 6,
  bakery: 5,
  pastry: 5,
  bar: 4,
  ice_cream: 4,
  fast_food: 2,
};

export interface RankedVenue {
  venue: VenueCandidate;
  score: number;
  reasons: string[];
}

export function scoreVenue(v: VenueCandidate, city: OsmCity, now = new Date()): RankedVenue {
  const t = v.tags;
  const reasons: string[] = [];
  let score = TYPE_POINTS[v.type];
  const add = (points: number, reason: string) => {
    score += points;
    reasons.push(reason);
  };

  if (t.wikidata || t.wikipedia) add(12, 'wikidata');
  if (v.website) add(5, 'website');
  if (v.openingHours) add(5, 'hours');
  if (t.cuisine) add(4, 'cuisine');
  if (v.phone) add(3, 'phone');
  if (v.address) add(3, 'address');
  if (v.nameLatin) add(2, 'latin_name');
  if (t['contact:instagram'] || t['contact:facebook'] || t.email || t['contact:email']) add(2, 'social');

  const surveyed = t.check_date ?? t['survey:date'] ?? t['check_date:opening_hours'];
  if (surveyed && yearsSince(surveyed, now) <= 2) add(4, 'recent_survey');

  if (v.osmTimestamp) {
    const age = yearsSince(v.osmTimestamp, now);
    if (age <= 3) add(3, 'recent_edit');
    else if (age >= 7) add(-6, 'stale');
  }

  // Detail mappers bothered to add (outdoor seating, wheelchair, diets ...).
  score += Math.min(Object.keys(t).length, 30) / 3;

  const km = distanceM(v, { lat: city.center[0], lng: city.center[1] }) / 1000;
  score += 8 * Math.exp(-km / 3);
  if (km <= 2) reasons.push('central');

  return { venue: v, score: Math.round(score * 10) / 10, reasons };
}

function yearsSince(dateLike: string, now: Date): number {
  const d = new Date(dateLike);
  if (Number.isNaN(d.getTime())) return Infinity;
  return (now.getTime() - d.getTime()) / (365.25 * 24 * 3600 * 1000);
}

export function shortlist(
  venues: VenueCandidate[],
  city: OsmCity,
  { size = DEFAULT_SHORTLIST_SIZE, now = new Date() }: { size?: number; now?: Date } = {},
): RankedVenue[] {
  const ranked = venues
    .filter((v) => !v.isChain)
    .map((v) => scoreVenue(v, city, now))
    .sort((a, b) => b.score - a.score || a.venue.osmId - b.venue.osmId);

  const cap = Math.max(1, Math.floor(size * MAX_CUISINE_SHARE));
  const perCuisine = new Map<string, number>();
  const picked: RankedVenue[] = [];
  for (const r of ranked) {
    if (picked.length >= size) break;
    // A venue counts against the cap of its first cuisine (or its type).
    const bucket = r.venue.cuisines[0] ?? r.venue.type;
    const n = perCuisine.get(bucket) ?? 0;
    if (n >= cap) continue;
    perCuisine.set(bucket, n + 1);
    picked.push(r);
  }
  return picked;
}
