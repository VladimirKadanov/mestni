// Cities the OpenStreetMap import knows about. The slug must match a row in
// the `cities` table. The bounding box (south, west, north, east) covers the
// built-up city; venues outside it are not fetched.

export interface OsmCity {
  slug: string;
  bbox: [south: number, west: number, north: number, east: number];
  /** Centre used for ranking (venues near the centre rank a little higher). */
  center: [lat: number, lng: number];
  /** Appended to street addresses, in Bulgarian. */
  addressSuffix: string;
}

export const OSM_CITIES: Record<string, OsmCity> = {
  sofia: {
    slug: 'sofia',
    // Sofia city and the near suburbs (Boyana, Dragalevtsi, Simeonovo, Pancharevo
    // edge, Lozenets ... Lyulin, Nadezhda, Mladost, Druzhba, Vrazhdebna).
    bbox: [42.6, 23.2, 42.76, 23.45],
    center: [42.6977, 23.3219],
    addressSuffix: 'София',
  },
};

export function getOsmCity(slug: string): OsmCity {
  const city = OSM_CITIES[slug];
  if (!city) throw new Error(`Unknown city "${slug}". Known: ${Object.keys(OSM_CITIES).join(', ')}`);
  return city;
}
