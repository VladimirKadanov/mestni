// OSM snapshot -> venues in the database. Safe to re-run: venues are matched
// by their OSM id, people's edits are kept (osm_sync = false), and reviews are
// never touched.

import type { PoolClient } from 'pg';
import type { Queryable } from '../db.js';
import type { OsmCity } from './cities.js';
import { dedupe, type ExistingVenues, ref } from './dedup.js';
import { normalizeElement, type SkipReason, type VenueCandidate } from './normalize.js';
import type { OverpassResult } from './overpass.js';
import { type RankedVenue, shortlist } from './rank.js';

/** Refuse to close missing venues if the snapshot is this much smaller than what we have. */
export const MIN_SNAPSHOT_RATIO = 0.8;

export interface PreparedImport {
  venues: VenueCandidate[];
  shortlist: RankedVenue[];
  osmTimestamp: string | null;
  stats: {
    elements: number;
    skipped: Partial<Record<SkipReason, number>>;
    duplicatesMerged: number;
    venues: number;
    chains: number;
    byType: Record<string, number>;
    withCuisine: number;
    withLatinName: number;
    unmappedCuisines: Record<string, number>;
  };
  merged: { dropped: string; keptAs: string; name: string }[];
}

/** Everything that does not need a database: normalise, dedupe, rank. */
export function prepareImport(
  snapshot: OverpassResult,
  city: OsmCity,
  {
    shortlistSize,
    now = new Date(),
    existing,
  }: { shortlistSize?: number; now?: Date; existing?: ExistingVenues } = {},
): PreparedImport {
  const skipped: Partial<Record<SkipReason, number>> = {};
  const candidates: VenueCandidate[] = [];
  for (const el of snapshot.elements) {
    const r = normalizeElement(el, city, now);
    if ('skip' in r) skipped[r.skip] = (skipped[r.skip] ?? 0) + 1;
    else candidates.push(r.venue);
  }
  const { venues, merged } = dedupe(candidates, existing);

  const byType: Record<string, number> = {};
  const unmapped: Record<string, number> = {};
  for (const v of venues) byType[v.type] = (byType[v.type] ?? 0) + 1;
  for (const c of candidates) for (const u of c.unmappedCuisines) unmapped[u] = (unmapped[u] ?? 0) + 1;

  return {
    venues,
    shortlist: shortlist(venues, city, { size: shortlistSize, now }),
    osmTimestamp: snapshot.osm3s?.timestamp_osm_base ?? null,
    merged,
    stats: {
      elements: snapshot.elements.length,
      skipped,
      duplicatesMerged: merged.length,
      venues: venues.length,
      chains: venues.filter((v) => v.isChain).length,
      byType,
      withCuisine: venues.filter((v) => v.cuisines.length).length,
      withLatinName: venues.filter((v) => v.nameLatin).length,
      unmappedCuisines: Object.fromEntries(Object.entries(unmapped).sort((a, b) => b[1] - a[1])),
    },
  };
}

export interface DbImportStats {
  runId: number;
  inserted: number;
  updated: number;
  keptManualEdits: number;
  closedMissing: number;
  closeSkippedReason: string | null;
  shortlisted: number;
}

/**
 * OSM objects this city already has in the database, with their review
 * counts, so duplicate merging keeps the record people already reviewed
 * instead of flipping to its twin when OSM details change.
 */
export async function loadExistingVenues(db: Queryable, city: OsmCity): Promise<ExistingVenues> {
  // Same lock writeImport takes, so nothing changes between reading and writing.
  await db.query(`select pg_advisory_xact_lock(727275, id) from cities where slug = $1`, [city.slug]);
  const { rows } = await db.query<{ ref: string; reviews: number }>(
    `select r.osm_type || '/' || r.osm_id as ref,
            (select count(*)::int from reviews rv where rv.restaurant_id = r.id) as reviews
       from restaurants r join cities c on c.id = r.city_id
      where c.slug = $1 and r.osm_id > 0`,
    [city.slug],
  );
  return new Map(rows.map((r) => [r.ref, r.reviews]));
}

/** Writes a prepared import inside the caller's transaction. */
export async function writeImport(
  tx: PoolClient,
  prepared: PreparedImport,
  city: OsmCity,
  { source, closeMissing = true }: { source: string; closeMissing?: boolean },
): Promise<DbImportStats> {
  const cityRow = (await tx.query<{ id: number }>(`select id from cities where slug = $1`, [city.slug])).rows[0];
  if (!cityRow) throw new Error(`City "${city.slug}" is not in the cities table`);
  const cityId = cityRow.id;

  // Concurrent imports of one city would fight over the same rows.
  await tx.query(`select pg_advisory_xact_lock(727275, $1)`, [cityId]);

  const runId = (
    await tx.query<{ id: number }>(
      `insert into osm_import_runs (city_id, source, osm_timestamp) values ($1, $2, $3) returning id`,
      [cityId, source, prepared.osmTimestamp],
    )
  ).rows[0]!.id;
  const seenAt = (await tx.query<{ now: Date }>(`select now()`)).rows[0]!.now;

  const cuisineIds = new Map(
    (await tx.query<{ id: number; slug: string }>(`select id, slug from cuisines`)).rows.map((r) => [r.slug, r.id]),
  );

  const stats: DbImportStats = {
    runId, inserted: 0, updated: 0, keptManualEdits: 0, closedMissing: 0, closeSkippedReason: null, shortlisted: 0,
  };
  const idsByRef = new Map<string, string>();

  for (const v of prepared.venues) {
    // Fields OSM owns. For venues a person has edited (osm_sync = false) the
    // existing values stay; only osm_last_seen_at moves.
    const synced = (col: string) => `${col} = case when restaurants.osm_sync then excluded.${col} else restaurants.${col} end`;
    const { rows } = await tx.query<{ id: string; inserted: boolean; osm_sync: boolean}>(
      `insert into restaurants
         (city_id, name, name_latin, address, phone, website, opening_hours, location,
          venue_type, osm_type, osm_id, osm_last_seen_at)
       values ($1, $2, $3, $4, $5, $6, $7, st_makepoint($8, $9)::geography, $10, $11, $12, $13)
       on conflict (osm_type, osm_id) do update set
         ${['name', 'name_latin', 'address', 'phone', 'website', 'opening_hours', 'location', 'venue_type'].map(synced).join(',\n         ')},
         -- Reopen only what the import closed itself, and never a rejected venue.
         status = case when restaurants.closed_by_import and restaurants.status = 'closed'
                            and restaurants.verification_status <> 'rejected'
                       then 'active' else restaurants.status end,
         closed_by_import = case when restaurants.closed_by_import and restaurants.status = 'closed'
                                      and restaurants.verification_status <> 'rejected'
                                 then false else restaurants.closed_by_import end,
         osm_last_seen_at = excluded.osm_last_seen_at
       returning id, (xmax = 0) as inserted, osm_sync`,
      [cityId, v.name, v.nameLatin, v.address, v.phone, v.website, v.openingHours, v.lng, v.lat, v.type, v.osmType, v.osmId, seenAt],
    );
    const row = rows[0]!;
    idsByRef.set(ref(v), row.id);
    if (row.inserted) stats.inserted++;
    else if (row.osm_sync) stats.updated++;
    else stats.keptManualEdits++;

    if (row.osm_sync) {
      const ids = v.cuisines.map((s) => cuisineIds.get(s)).filter((id): id is number => id !== undefined);
      await tx.query(`delete from restaurant_cuisines where restaurant_id = $1 and cuisine_id <> all($2::smallint[])`, [row.id, ids]);
      await tx.query(
        `insert into restaurant_cuisines (restaurant_id, cuisine_id)
         select $1, unnest($2::smallint[]) on conflict do nothing`,
        [row.id, ids],
      );
    }
  }

  // Venues that disappeared from OSM have usually closed. Guard against a
  // truncated download closing half the city.
  if (closeMissing) {
    const active = (
      await tx.query<{ n: number }>(
        `select count(*)::int as n from restaurants where city_id = $1 and osm_id > 0 and status = 'active'`,
        [cityId],
      )
    ).rows[0]!.n;
    const before = active - stats.inserted;
    if (before > 0 && prepared.venues.length < before * MIN_SNAPSHOT_RATIO) {
      stats.closeSkippedReason = `snapshot has ${prepared.venues.length} venues, database had ${before} active; not closing anything`;
    } else {
      const { rowCount } = await tx.query(
        `update restaurants set status = 'closed', closed_by_import = true
         where city_id = $1 and osm_id > 0 and osm_sync and status = 'active'
           and (osm_last_seen_at is null or osm_last_seen_at < $2)`,
        [cityId, seenAt],
      );
      stats.closedMissing = rowCount ?? 0;
    }
  }

  // Shortlist: refresh ranks, never undo a person's verified/rejected call.
  await tx.query(
    `update restaurants set shortlist_rank = null,
       verification_status = case when verification_status = 'shortlisted' then 'unverified' else verification_status end
     where city_id = $1 and (shortlist_rank is not null or verification_status = 'shortlisted')`,
    [cityId],
  );
  const ids = prepared.shortlist.map((r) => idsByRef.get(ref(r.venue))!);
  const ranks = prepared.shortlist.map((_, i) => i + 1);
  const res = await tx.query(
    `update restaurants r set shortlist_rank = s.rank,
       verification_status = case when r.verification_status = 'unverified' then 'shortlisted' else r.verification_status end
     from unnest($1::uuid[], $2::int[]) as s(id, rank)
     where r.id = s.id`,
    [ids, ranks],
  );
  stats.shortlisted = res.rowCount ?? 0;

  await tx.query(`update osm_import_runs set stats = $2, finished_at = now() where id = $1`, [
    runId,
    JSON.stringify({ ...prepared.stats, db: stats }),
  ]);
  return stats;
}
