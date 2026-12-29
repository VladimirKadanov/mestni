import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, expectContract, insertReview, insertVenue, setup, signIn, teardown, type TestContext } from './helpers.js';

let ctx: TestContext;
const ids: Record<string, string> = {};
let n = 0;

async function reviews(venueId: string, ratings: number[]) {
  for (const r of ratings) await insertReview(ctx.db, venueId, r, `r${n++}@example.com`);
}

// Sofia centre; 0.009 degrees of latitude is about 1 km.
const LAT = 42.6977;
const LNG = 23.3219;

beforeAll(async () => {
  ctx = await setup();
  ids.center = await insertVenue(ctx.db, { name: 'Център', lat: LAT, lng: LNG, cuisines: ['bulgarian'] });
  ids.km2 = await insertVenue(ctx.db, { name: 'Два км', lat: LAT + 0.018, lng: LNG, cuisines: ['italian'] });
  ids.km2_8 = await insertVenue(ctx.db, { name: 'Почти три км', lat: LAT - 0.0252, lng: LNG, cuisines: ['bulgarian'] });
  ids.km3_5 = await insertVenue(ctx.db, { name: 'Три и половина км', lat: LAT + 0.0315, lng: LNG });
  ids.west = await insertVenue(ctx.db, { name: 'Запад', lat: LAT, lng: LNG - 0.1 });

  // Varna, for rankings.
  const varna = (name: string, cuisines: string[] = []) => insertVenue(ctx.db, { name, city: 'varna', lat: 43.2, lng: 27.9, cuisines });
  ids.sure5 = await varna('Шест петици', ['seafood']);
  ids.three5 = await varna('Три петици', ['seafood']);
  ids.four = await varna('Четворки А');
  ids.fourTwin = await varna('Четворки Б');
  ids.few = await varna('Две петици', ['seafood']);
  ids.verifiedOnly = await varna('Без отзиви');
  await reviews(ids.sure5, [5, 5, 5, 5, 5, 5]);
  await reviews(ids.three5, [5, 5, 5]);
  await reviews(ids.four, [4, 4, 4]);
  await reviews(ids.fourTwin, [4, 4, 4]);
  await reviews(ids.few, [5, 5]);
});
afterAll(() => teardown(ctx));

const search = (qs: string) => ctx.app.inject({ method: 'GET', url: `/v1/venues?${qs}` });
const names = (res: { json(): { items: { name: string }[] } }) => res.json().items.map((v) => v.name);

describe('near me', () => {
  it('defaults to a 3 km radius, nearest first', async () => {
    const res = await search(`lat=${LAT}&lng=${LNG}`);
    expectContract(res, 'GET', '/v1/venues', 200);
    expect(names(res)).toEqual(['Център', 'Два км', 'Почти три км']);
    const d = res.json().items.map((v: { distanceM: number }) => v.distanceM);
    expect(d[0]).toBe(0);
    expect(d[1]).toBeGreaterThan(1900);
    expect(d[2]).toBeLessThan(3000);
    expect(d).toEqual([...d].sort((a, b) => a - b));
  });

  it('sort=distance with a filter, and a wider radius', async () => {
    expect(names(await search(`lat=${LAT}&lng=${LNG}&cuisine=bulgarian&sort=distance`))).toEqual(['Център', 'Почти три км']);
    expect(names(await search(`lat=${LAT}&lng=${LNG}&radiusM=4000`))).toContain('Три и половина км');
    expectContract(await search('sort=distance'), 'GET', '/v1/venues', 400);
  });
});

describe('map viewport (bbox)', () => {
  const box = `${LNG - 0.01},${LAT - 0.03},${LNG + 0.01},${LAT + 0.035}`;

  it('returns venues inside the box with location and cuisines', async () => {
    const res = await search(`bbox=${box}&limit=200`);
    expectContract(res, 'GET', '/v1/venues', 200);
    expect(names(res).sort()).toEqual(['Два км', 'Почти три км', 'Три и половина км', 'Център'].sort());
    const center = res.json().items.find((v: { name: string }) => v.name === 'Център');
    expect(center.location).toEqual({ lat: LAT, lng: LNG });
    expect(center.cuisines.map((c: { slug: string }) => c.slug)).toEqual(['bulgarian']);
    expect(center).not.toHaveProperty('distanceM');
  });

  it('combines with filters; lat/lng only add distanceM and no radius', async () => {
    expect(names(await search(`bbox=${box}&cuisine=italian`))).toEqual(['Два км']);
    expect(names(await search(`bbox=${box}&q=centar`))).toEqual(['Център']);
    const withPoint = await search(`bbox=${box}&lat=${LAT}&lng=${LNG}&radiusM=100&sort=distance`);
    expectContract(withPoint, 'GET', '/v1/venues', 200);
    expect(names(withPoint)).toEqual(['Център', 'Два км', 'Почти три км', 'Три и половина км']);
    expect(withPoint.json().items[3].distanceM).toBeGreaterThan(3400);
  });

  it('rejects malformed, degenerate and too large boxes', async () => {
    for (const bad of [
      '1,2,3',
      'a,b,c,d',
      '23.4,42.6,23.3,42.7', // west > east
      '23.3,42.7,23.4,42.7', // zero height
      '23.3,42.6,23.4,95',
      '10,40,30,45', // 20 degrees wide
    ]) {
      const res = await search(`bbox=${encodeURIComponent(bad)}`);
      expectContract(res, 'GET', '/v1/venues', 400);
    }
  });

  it('allows limit up to 200 only with a bbox', async () => {
    expectContract(await search('limit=100'), 'GET', '/v1/venues', 400);
    expectContract(await search(`bbox=${box}&limit=201`), 'GET', '/v1/venues', 400);
    expectContract(await search(`bbox=${box}&limit=200`), 'GET', '/v1/venues', 200);
  });

  it('uses the geometry index for the box', async () => {
    await ctx.db.query('analyze restaurants');
    const client = await ctx.db.connect();
    try {
      await client.query('set enable_seqscan = off');
      const { rows } = await client.query<{ 'QUERY PLAN': string }>(
        `explain select id from restaurants r
          where r.location::geometry && st_makeenvelope(23.3, 42.6, 23.4, 42.7, 4326)`,
      );
      expect(rows.map((r) => r['QUERY PLAN']).join('\n')).toContain('restaurants_location_geom_idx');
    } finally {
      await client.query('reset enable_seqscan');
      client.release();
    }
  });
});

describe('rankings', () => {
  it('ranks venues with a visible score by ranking score, with stable ties', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/v1/rankings?city=varna' });
    expectContract(res, 'GET', '/v1/rankings', 200);
    const items = res.json().items as { rank: number; id: string; name: string; score: { value: number | null } }[];
    const twins = [ids.four, ids.fourTwin].sort();
    expect(items.map((v) => v.id)).toEqual([ids.sure5, ids.three5, ...twins]);
    expect(items.map((v) => v.rank)).toEqual([1, 2, 3, 4]);
    expect(items.every((v) => v.score.value !== null)).toBe(true);
  });

  it('filters by cuisine and limits', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/v1/rankings?city=varna&cuisine=seafood&limit=1' });
    expectContract(res, 'GET', '/v1/rankings', 200);
    expect(res.json().items.map((v: { id: string; rank: number }) => [v.id, v.rank])).toEqual([[ids.sure5, 1]]);
  });

  it('needs a known city and cuisine', async () => {
    expectContract(await ctx.app.inject({ method: 'GET', url: '/v1/rankings' }), 'GET', '/v1/rankings', 400);
    expectContract(await ctx.app.inject({ method: 'GET', url: '/v1/rankings?city=varna&limit=101' }), 'GET', '/v1/rankings', 400);
    expectContract(await ctx.app.inject({ method: 'GET', url: '/v1/rankings?city=atlantis' }), 'GET', '/v1/rankings', 404);
    expectContract(
      await ctx.app.inject({ method: 'GET', url: '/v1/rankings?city=varna&cuisine=martian' }),
      'GET',
      '/v1/rankings',
      404,
    );
    const empty = await ctx.app.inject({ method: 'GET', url: '/v1/rankings?city=burgas' });
    expect(empty.json().items).toEqual([]);
  });

  it('respects the verified-only switch', async () => {
    await ctx.db.query(`update app_settings set value = 1 where key = 'venues_verified_only'`);
    await ctx.db.query(`update restaurants set verification_status = 'verified' where id = $1`, [ids.three5]);
    try {
      const res = await ctx.app.inject({ method: 'GET', url: '/v1/rankings?city=varna' });
      expect(res.json().items.map((v: { id: string }) => v.id)).toEqual([ids.three5]);
      const cuisines = await ctx.app.inject({ method: 'GET', url: '/v1/cuisines?city=varna' });
      const seafood = cuisines.json().items.find((c: { slug: string }) => c.slug === 'seafood');
      expect(seafood.venueCount).toBe(1);
    } finally {
      await ctx.db.query(`update app_settings set value = 0 where key = 'venues_verified_only'`);
    }
  });
});

describe('cuisines with venue counts', () => {
  it('adds venueCount for a city, and stays the same without one', async () => {
    const plain = await ctx.app.inject({ method: 'GET', url: '/v1/cuisines' });
    expectContract(plain, 'GET', '/v1/cuisines', 200);
    expect(plain.json().items[0]).not.toHaveProperty('venueCount');

    const res = await ctx.app.inject({ method: 'GET', url: '/v1/cuisines?city=sofia' });
    expectContract(res, 'GET', '/v1/cuisines', 200);
    const counts = Object.fromEntries(res.json().items.map((c: { slug: string; venueCount: number }) => [c.slug, c.venueCount]));
    expect(counts).toMatchObject({ bulgarian: 2, italian: 1, seafood: 0 });
    expect(res.json().items.map((c: { slug: string }) => c.slug)).toEqual(plain.json().items.map((c: { slug: string }) => c.slug));

    expectContract(await ctx.app.inject({ method: 'GET', url: '/v1/cuisines?city=atlantis' }), 'GET', '/v1/cuisines', 404);
  });
});

describe('venue page extras', () => {
  it('has photoCount and coverPhoto even without photos', async () => {
    const token = await signIn(ctx, 'viewer@example.com', 'Viewer');
    const res = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${ids.center}`, headers: bearer(token) });
    expectContract(res, 'GET', '/v1/venues/{venueId}', 200);
    expect(res.json()).toMatchObject({ photoCount: 0, coverPhoto: null, openingHours: null, myListIds: [] });
  });
});
