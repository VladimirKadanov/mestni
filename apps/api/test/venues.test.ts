import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, expectContract, insertVenue, setup, signIn, teardown, type TestContext } from './helpers.js';

let ctx: TestContext;
const ids: Record<string, string> = {};

beforeAll(async () => {
  ctx = await setup();
  ids.happy = await insertVenue(ctx.db, { name: 'Щастливеца', lat: 42.6905, lng: 23.3185, cuisines: ['bulgarian'] });
  ids.house = await insertVenue(ctx.db, {
    name: 'Хаджидрагановите къщи',
    nameLatin: 'Hadjidraganov Houses',
    lat: 42.7003,
    lng: 23.3156,
    cuisines: ['bulgarian', 'grill'],
  });
  ids.sushi = await insertVenue(ctx.db, { name: 'Sushi Zen', lat: 42.6600, lng: 23.2900, cuisines: ['japanese'] });
  ids.plovdiv = await insertVenue(ctx.db, { name: 'Пълдин', city: 'plovdiv', lat: 42.1475, lng: 24.7520 });
  ids.hidden = await insertVenue(ctx.db, { name: 'Скрит', status: 'hidden' });
  ids.closed = await insertVenue(ctx.db, { name: 'Затворен', status: 'closed' });
});
afterAll(() => teardown(ctx));

const search = (qs: string) => ctx.app.inject({ method: 'GET', url: `/v1/venues?${qs}` });
const names = (res: { json(): { items: { name: string }[] } }) => res.json().items.map((v) => v.name);

describe('reference data', () => {
  it('lists cities and cuisines in both languages', async () => {
    const cities = await ctx.app.inject({ method: 'GET', url: '/v1/cities' });
    expectContract(cities, 'GET', '/v1/cities', 200);
    expect(cities.json().items.map((c: { slug: string }) => c.slug)).toEqual(['sofia', 'plovdiv', 'varna', 'burgas']);
    const cuisines = await ctx.app.inject({ method: 'GET', url: '/v1/cuisines' });
    expectContract(cuisines, 'GET', '/v1/cuisines', 200);
  });
});

describe('discovery', () => {
  it.each([
    ['Cyrillic', 'Щастлив'],
    ['official Latin', 'shtastlivetsa'],
    ['casual Latin', 'shtastliveca'],
    ['a typo', 'shtastlivca'],
  ])('finds a Cyrillic name typed in %s', async (_label, q) => {
    const res = await search(`q=${encodeURIComponent(q)}`);
    expectContract(res, 'GET', '/v1/venues', 200);
    expect(names(res)[0]).toBe('Щастливеца');
  });

  it('finds Latin names typed in Cyrillic', async () => {
    expect(names(await search(`q=${encodeURIComponent('суши')}`))).toEqual(['Sushi Zen']);
  });

  it('matches the stored Latin name too', async () => {
    expect(names(await search('q=hadjidraganov'))).toEqual(['Хаджидрагановите къщи']);
  });

  it('filters by city and cuisine, and hides hidden and closed venues', async () => {
    expect(names(await search('city=plovdiv'))).toEqual(['Пълдин']);
    expect(names(await search('cuisine=grill'))).toEqual(['Хаджидрагановите къщи']);
    const all = names(await search('limit=50'));
    expect(all).not.toContain('Скрит');
    expect(all).not.toContain('Затворен');
  });

  it('near me: filters by radius and sorts by distance', async () => {
    const res = await search('lat=42.6905&lng=23.3185&radiusM=2000');
    expectContract(res, 'GET', '/v1/venues', 200);
    const items = res.json().items;
    expect(items.map((v: { name: string }) => v.name)).toEqual(['Щастливеца', 'Хаджидрагановите къщи']);
    expect(items[0].distanceM).toBe(0);
    expect(items[1].distanceM).toBeGreaterThan(1000);
  });

  it('paginates with a cursor', async () => {
    const first = await search('city=sofia&limit=2&sort=newest');
    expect(first.json().items).toHaveLength(2);
    const next = first.json().nextCursor;
    expect(next).toBeTruthy();
    const second = await search(`city=sofia&limit=2&sort=newest&cursor=${next}`);
    expect(second.json().items).toHaveLength(1);
    expect(second.json().nextCursor).toBeNull();
    expectContract(await search('cursor=garbage'), 'GET', '/v1/venues', 400);
  });

  it('rejects half a location', async () => {
    expectContract(await search('lat=42.7'), 'GET', '/v1/venues', 400);
  });
});

describe('venue page', () => {
  it('shows the venue, with myReview for the signed-in author', async () => {
    const anon = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${ids.house}` });
    expectContract(anon, 'GET', '/v1/venues/{venueId}', 200);
    expect(anon.json()).toMatchObject({
      name: 'Хаджидрагановите къщи',
      score: { value: null, reviewCount: 0 },
      myReview: null,
      status: 'active',
    });

    const token = await signIn(ctx, 'page@example.com', 'Page');
    await ctx.app.inject({
      method: 'POST',
      url: `/v1/venues/${ids.house}/reviews`,
      headers: bearer(token),
      payload: { rating: 5, visitedOn: '2026-11-01' },
    });
    const mine = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${ids.house}`, headers: bearer(token) });
    expectContract(mine, 'GET', '/v1/venues/{venueId}', 200);
    expect(mine.json().myReview.rating).toBe(5);
    // One review is below the minimum, so no score is shown yet.
    expect(mine.json().score).toEqual({ value: null, reviewCount: 1 });
  });

  it('closed venues still open by id; hidden ones are 404', async () => {
    expect((await ctx.app.inject({ method: 'GET', url: `/v1/venues/${ids.closed}` })).json().status).toBe('closed');
    const hidden = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${ids.hidden}` });
    expectContract(hidden, 'GET', '/v1/venues/{venueId}', 404);
  });
});
