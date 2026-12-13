// Files the import writes for people: the shortlist checklist and a report.

import type { PreparedImport } from './import.js';
import type { RankedVenue } from './rank.js';

export const OSM_ATTRIBUTION = '© OpenStreetMap contributors, ODbL 1.0 — https://www.openstreetmap.org/copyright';

export function importReport(p: PreparedImport) {
  return {
    attribution: OSM_ATTRIBUTION,
    osmTimestamp: p.osmTimestamp,
    stats: p.stats,
    duplicatesMerged: p.merged,
  };
}

const CSV_COLUMNS = [
  'rank', 'score', 'verified', 'notes', 'name', 'name_latin', 'type', 'cuisines', 'address',
  'website', 'phone', 'opening_hours', 'why_ranked', 'osm_url', 'lat', 'lng',
] as const;

/** The checklist a person works through: fill in `verified` (yes/no/closed) and `notes`. */
export function shortlistCsv(list: RankedVenue[]): string {
  const rows = list.map((r, i) => {
    const v = r.venue;
    const cells: Record<(typeof CSV_COLUMNS)[number], string | number | null> = {
      rank: i + 1,
      score: r.score,
      verified: '',
      notes: '',
      name: v.name,
      name_latin: v.nameLatin,
      type: v.type,
      cuisines: v.cuisines.join(' '),
      address: v.address,
      website: v.website,
      phone: v.phone,
      opening_hours: v.openingHours,
      why_ranked: r.reasons.join(' '),
      osm_url: `https://www.openstreetmap.org/${v.osmType}/${v.osmId}`,
      lat: v.lat.toFixed(6),
      lng: v.lng.toFixed(6),
    };
    return CSV_COLUMNS.map((c) => csvCell(cells[c])).join(',');
  });
  return `${CSV_COLUMNS.join(',')}\n${rows.join('\n')}\n`;
}

function csvCell(v: string | number | null): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}
