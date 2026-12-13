// Which OpenStreetMap objects count as venues, and what we call them.
//
// Default chosen for launch (an open question in the plan): places where you
// sit down to eat or drink, plus bakeries and pastry shops, because Bulgarians
// review banitsa and cakes as eagerly as restaurants. Left out on purpose:
// nightclubs, hookah lounges, food courts (the stalls inside are mapped on
// their own), vending machines, hotel restaurants without their own tags.

export const VENUE_TYPES = [
  'restaurant',
  'cafe',
  'fast_food',
  'bar',
  'pub',
  'biergarten',
  'ice_cream',
  'bakery',
  'pastry',
] as const;

export type VenueType = (typeof VENUE_TYPES)[number];

/** OSM key/value pairs that the Overpass query selects. */
export const OSM_SELECTORS: { key: 'amenity' | 'shop'; value: string; type: VenueType }[] = [
  { key: 'amenity', value: 'restaurant', type: 'restaurant' },
  { key: 'amenity', value: 'cafe', type: 'cafe' },
  { key: 'amenity', value: 'fast_food', type: 'fast_food' },
  { key: 'amenity', value: 'bar', type: 'bar' },
  { key: 'amenity', value: 'pub', type: 'pub' },
  { key: 'amenity', value: 'biergarten', type: 'biergarten' },
  { key: 'amenity', value: 'ice_cream', type: 'ice_cream' },
  { key: 'shop', value: 'bakery', type: 'bakery' },
  { key: 'shop', value: 'pastry', type: 'pastry' },
  { key: 'shop', value: 'confectionery', type: 'pastry' },
];

/** The venue type for a set of OSM tags, or null when it is not a venue. amenity wins over shop. */
export function venueTypeOf(tags: Record<string, string>): VenueType | null {
  for (const key of ['amenity', 'shop'] as const) {
    const value = tags[key];
    if (!value) continue;
    const hit = OSM_SELECTORS.find((s) => s.key === key && s.value === value);
    if (hit) return hit.type;
  }
  return null;
}
