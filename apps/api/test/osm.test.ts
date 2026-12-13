import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPool, type Db, withTransaction } from '../src/db.js';
import { runMigrations } from '../src/migrate.js';
import { getOsmCity } from '../src/osm/cities.js';
import { mapCuisines } from '../src/osm/cuisines.js';
import { dedupe, nameKey, searchKey } from '../src/osm/dedup.js';
import { prepareImport, writeImport } from '../src/osm/import.js';
import { normalizeElement } from '../src/osm/normalize.js';
import { buildOverpassQuery, compactSnapshot, type OverpassResult } from '../src/osm/overpass.js';
import { shortlistCsv } from '../src/osm/report.js';
import { TEST_DATABASE_URL } from './helpers.js';

const sofia = getOsmCity('sofia');
const NOW = new Date('2026-12-13T00:00:00Z');
const fixture = (): OverpassResult =>
  JSON.parse(readFileSync(new URL('./fixtures/osm-sofia-small.json', import.meta.url), 'utf8'));

describe('OSM normalisation (no database)', () => {
  it('builds a bbox query for every venue type, named objects only', () => {
    const q = buildOverpassQuery(sofia);
    expect(q).toContain('nwr["amenity"="restaurant"]["name"](42.6,23.2,42.76,23.45);');
    expect(q).toContain('nwr["shop"="bakery"]');
    expect(q).toContain('out center meta;');
  });

  it('maps names, address, phone, website and cuisines', () => {
    const r = normalizeElement(fixture().elements[0]!, sofia, NOW);
    if (!('venue' in r)) throw new Error('expected a venue');
    expect(r.venue).toMatchObject({
      name: 'Механа Чучура',
      nameLatin: 'Mehana Chuchura',
      address: 'улица Шишман 12, София',
      phone: '+359 2 123 4567',
      website: 'https://chuchura.bg/',
      openingHours: 'Mo-Su 11:00-23:00',
      cuisines: ['bulgarian', 'grill'],
      type: 'restaurant',
      isChain: false,
    });
  });

  it('skips unnamed, closed, out-of-town and non-venue objects', () => {
    const reasons = fixture().elements.map((e) => {
      const r = normalizeElement(e, sofia, NOW);
      return 'skip' in r ? r.skip : 'ok';
    });
    expect(reasons).toEqual(['ok', 'ok', 'ok', 'ok', 'no_name', 'closed', 'outside_city', 'ok', 'ok', 'ok', 'not_a_venue', 'ok']);
  });

  it('maps cuisines, keeps unknown values for the report, adds type defaults', () => {
    expect(mapCuisines({ cuisine: 'sushi;ramen;klingon' }, 'restaurant')).toEqual({ slugs: ['asian', 'japanese'], unmapped: ['klingon'] });
    expect(mapCuisines({}, 'cafe').slugs).toEqual(['cafe']);
    expect(mapCuisines({ 'diet:vegan': 'only' }, 'restaurant').slugs).toEqual(['vegetarian']);
    expect(mapCuisines({ cuisine: 'banitsa' }, 'bakery').slugs).toEqual(['bakery', 'bulgarian']);
  });

  it('folds Cyrillic and Latin spellings to one name key', () => {
    expect(nameKey('Механа Чучура')).toBe(nameKey('Mehana Chuchura'));
    expect(nameKey('Ресторант Щастливеца')).toBe(nameKey('Shtastliveca'));
  });

  it('merges the node and building of one place, keeps same-name places far apart', () => {
    const cands = fixture().elements.flatMap((e) => {
      const r = normalizeElement(e, sofia, NOW);
      return 'venue' in r ? [r.venue] : [];
    });
    const { venues, merged } = dedupe(cands);
    expect(merged).toEqual([{ dropped: 'way/202', keptAs: 'node/101', name: 'Mehana Chuchura' }]);
    const chuchura = venues.find((v) => v.osmId === 101)!;
    expect(chuchura.cuisines).toEqual(['balkan', 'bulgarian', 'grill']); // filled from the way
    expect(venues.filter((v) => v.name === 'Sushi Zen')).toHaveLength(2); // 8 km apart
  });

  it('ranks documented independents first and never shortlists chains', () => {
    const p = prepareImport(fixture(), sofia, { shortlistSize: 5, now: NOW });
    expect(p.shortlist[0]!.venue.osmId).toBe(101);
    expect(p.shortlist[0]!.reasons).toEqual(expect.arrayContaining(['wikidata', 'website', 'hours', 'recent_survey']));
    expect(p.shortlist.map((r) => r.venue.name)).not.toContain("McDonald's");
    expect(p.stats).toMatchObject({ elements: 12, venues: 7, duplicatesMerged: 1, chains: 1, unmappedCuisines: { klingon: 1 } });
  });

  it('caps one cuisine at 15% of the shortlist', () => {
    const snap: OverpassResult = {
      elements: Array.from({ length: 40 }, (_, i) => ({
        type: 'node' as const, id: 1000 + i, lat: 42.69 + i * 0.001, lon: 23.32,
        tags: { amenity: 'restaurant', name: `Pizza ${i}`, cuisine: i < 30 ? 'pizza' : 'greek' },
      })),
    };
    const p = prepareImport(snap, sofia, { shortlistSize: 20, now: NOW });
    expect(p.shortlist.filter((r) => r.venue.cuisines[0] === 'pizza')).toHaveLength(3);
  });

  it('writes a CSV checklist with OSM links and quoting', () => {
    const p = prepareImport(fixture(), sofia, { shortlistSize: 2, now: NOW });
    const lines = shortlistCsv(p.shortlist).trim().split('\n');
    expect(lines[0]).toBe('rank,score,verified,notes,name,name_latin,type,cuisines,address,website,phone,opening_hours,why_ranked,osm_url,lat,lng');
    expect(lines[1]).toContain('"улица Шишман 12, София"');
    expect(lines[1]).toContain('https://www.openstreetmap.org/node/101');
  });

  it('compacts and sorts Overpass output, using way centres', () => {
    const snap = compactSnapshot({
      elements: [
        { type: 'way', id: 5, center: { lat: 1, lon: 2 }, tags: { b: '1', a: '2' } },
        { type: 'node', id: 9, lat: 3, lon: 4 },
        { type: 'relation', id: 1 },
      ],
    });
    expect(snap.elements).toEqual([
      { type: 'node', id: 9, lat: 3, lon: 4, version: undefined, timestamp: undefined, tags: {} },
      { type: 'way', id: 5, lat: 1, lon: 2, version: undefined, timestamp: undefined, tags: { a: '2', b: '1' } },
    ]);
    expect(snap.osm3s?.copyright).toContain('ODbL');
  });
});

describe('OSM import into the database', () => {
  let db: Db;
  beforeAll(async () => {
    db = createPool(TEST_DATABASE_URL);
    await db.query('drop schema if exists public cascade; create schema public;');
    await runMigrations(db, () => {});
  });
  afterAll(async () => {
    await db.end();
  });

  const run = (snap: OverpassResult, opts: { closeMissing?: boolean } = {}) =>
    withTransaction(db, (tx) =>
      writeImport(tx, prepareImport(snap, sofia, { shortlistSize: 3, now: NOW }), sofia, { source: 'test', ...opts }),
    );

  it('JS search key matches the SQL one', async () => {
    const names = ['Механа Чучура', 'Щастливеца', 'Кафе „Жълто“', 'Café Ünïcode', 'Ябълка & Юзда'];
    const { rows } = await db.query<{ k: string }>(`select search_key(n) as k from unnest($1::text[]) n`, [names]);
    expect(rows.map((r) => r.k)).toEqual(names.map(searchKey));
  });

  it('inserts venues with cuisines, type and shortlist ranks', async () => {
    const s = await run(fixture());
    expect(s).toMatchObject({ inserted: 7, updated: 0, closedMissing: 0, shortlisted: 3 });
    const { rows } = await db.query(
      `select r.name, r.name_latin, r.venue_type, r.verification_status, r.shortlist_rank, r.status,
              array(select c.slug from restaurant_cuisines rc join cuisines c on c.id = rc.cuisine_id
                    where rc.restaurant_id = r.id order by c.slug) as cuisines
       from restaurants r where osm_type = 'node' and osm_id = 101`,
    );
    expect(rows[0]).toEqual({
      name: 'Механа Чучура', name_latin: 'Mehana Chuchura', venue_type: 'restaurant',
      verification_status: 'shortlisted', shortlist_rank: 1, status: 'active',
      cuisines: ['balkan', 'bulgarian', 'grill'],
    });
    // Search works on the Latin spelling of a Cyrillic-only name.
    const hit = await db.query(`select name from restaurants where search_text like '%' || search_key('Kafe Shtastie') || '%'`);
    expect(hit.rows).toEqual([{ name: 'Кафе Щастие' }]);
  });

  it('re-import updates in place, keeps manual edits and verification calls', async () => {
    await db.query(`update restaurants set name = 'Ръчно име', osm_sync = false where osm_id = 103`);
    await db.query(`update restaurants set verification_status = 'verified' where osm_id = 101`);
    const snap = fixture();
    snap.elements[3]!.tags!.name = 'Кафе Щастие 2';
    const s = await run(snap);
    expect(s).toMatchObject({ inserted: 0, updated: 6, keptManualEdits: 1, closedMissing: 0 });
    const names = await db.query(`select osm_id, name, verification_status from restaurants where osm_id in (101, 103, 104) order by osm_id`);
    expect(names.rows).toEqual([
      { osm_id: 101, name: 'Механа Чучура', verification_status: 'verified' },
      { osm_id: 103, name: 'Ръчно име', verification_status: expect.any(String) },
      { osm_id: 104, name: 'Кафе Щастие 2', verification_status: expect.any(String) },
    ]);
    expect((await db.query(`select count(*)::int as n from restaurants`)).rows[0].n).toBe(7);
  });

  it('closes venues that vanished from OSM and reopens them when they return', async () => {
    const snap = fixture();
    snap.elements = snap.elements.filter((e) => e.id !== 110);
    const s = await run(snap);
    expect(s.closedMissing).toBe(1);
    expect((await db.query(`select status from restaurants where osm_id = 110`)).rows[0].status).toBe('closed');
    await run(fixture());
    expect((await db.query(`select status from restaurants where osm_id = 110`)).rows[0].status).toBe('active');
  });

  it('refuses to close anything when the snapshot looks truncated', async () => {
    const snap = fixture();
    snap.elements = snap.elements.slice(0, 2);
    const s = await run(snap);
    expect(s.closedMissing).toBe(0);
    expect(s.closeSkippedReason).toMatch(/not closing/);
    const runs = await db.query(`select count(*)::int as n from osm_import_runs where finished_at is not null`);
    expect(runs.rows[0].n).toBe(5);
  });
});
