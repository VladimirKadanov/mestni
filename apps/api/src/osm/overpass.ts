// Downloads venues for a city from the Overpass API.
// Data © OpenStreetMap contributors, ODbL 1.0 (see data/osm/README.md).

import type { OsmCity } from './cities.js';
import { OSM_SELECTORS } from './venue-types.js';

export const DEFAULT_OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
// Overpass asks automated clients to identify themselves.
const USER_AGENT = 'mestni-osm-import/0.1 (restaurant guide; weekly refresh)';

export interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  /** Present on ways and relations with `out center`. */
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
  version?: number;
  timestamp?: string;
}

export interface OverpassResult {
  version?: number;
  generator?: string;
  osm3s?: { timestamp_osm_base?: string; copyright?: string };
  elements: OverpassElement[];
}

export function buildOverpassQuery(city: OsmCity): string {
  const bbox = city.bbox.join(',');
  // Only named objects: an unnamed café is not something we can list.
  const lines = OSM_SELECTORS.map((s) => `  nwr["${s.key}"="${s.value}"]["name"](${bbox});`);
  return `[out:json][timeout:180];\n(\n${lines.join('\n')}\n);\nout center meta;`;
}

export async function fetchOverpass(
  city: OsmCity,
  { url = DEFAULT_OVERPASS_URL, attempts = 4 }: { url?: string; attempts?: number } = {},
): Promise<OverpassResult> {
  const query = buildOverpassQuery(city);
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, 15_000 * 2 ** (i - 1)));
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': USER_AGENT },
        body: new URLSearchParams({ data: query }),
      });
      // 429 / 504 mean "busy, try later"; anything else non-2xx is a real error.
      if (res.status === 429 || res.status === 504) throw new Error(`Overpass busy (HTTP ${res.status})`);
      if (!res.ok) throw new Error(`Overpass HTTP ${res.status}: ${(await res.text()).slice(0, 500)}`);
      const json = (await res.json()) as OverpassResult & { remark?: string };
      // Overpass reports timeouts inside a 200 response.
      if (json.remark && /error|timed out/i.test(json.remark)) throw new Error(`Overpass: ${json.remark}`);
      return json;
    } catch (err) {
      lastError = err;
      console.warn(`overpass attempt ${i + 1}/${attempts} failed: ${(err as Error).message}`);
    }
  }
  throw lastError;
}

/**
 * Keeps only what the import uses, sorted by type and id, so a snapshot file
 * diffs cleanly from one week to the next.
 */
export function compactSnapshot(result: OverpassResult): OverpassResult {
  const elements = result.elements
    .map((e) => {
      const lat = e.lat ?? e.center?.lat;
      const lon = e.lon ?? e.center?.lon;
      return { type: e.type, id: e.id, lat, lon, version: e.version, timestamp: e.timestamp, tags: sortKeys(e.tags ?? {}) };
    })
    .filter((e) => e.lat !== undefined && e.lon !== undefined)
    .sort((a, b) => a.type.localeCompare(b.type) || a.id - b.id);
  return {
    osm3s: {
      timestamp_osm_base: result.osm3s?.timestamp_osm_base,
      copyright: 'The data included in this document is from www.openstreetmap.org. The data is made available under ODbL.',
    },
    elements,
  };
}

function sortKeys(tags: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(tags).sort(([a], [b]) => a.localeCompare(b)));
}
