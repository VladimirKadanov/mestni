import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_CUSTOM_LISTS, MAX_LIST_ITEMS } from '../src/routes/lists.js';
import { bearer, expectContract, insertVenue, setup, signIn, teardown, type TestContext } from './helpers.js';

let ctx: TestContext;
let alice: string;
let bob: string;
const venues: Record<string, string> = {};

beforeAll(async () => {
  ctx = await setup();
  alice = await signIn(ctx, 'alice@example.com', 'Alice');
  bob = await signIn(ctx, 'bob@example.com', 'Bob');
  venues.a = await insertVenue(ctx.db, { name: 'Първо', cuisines: ['bulgarian'] });
  venues.b = await insertVenue(ctx.db, { name: 'Второ' });
  venues.c = await insertVenue(ctx.db, { name: 'Трето' });
  venues.hidden = await insertVenue(ctx.db, { name: 'Скрито', status: 'hidden' });
});
afterAll(() => teardown(ctx));

const req = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, token?: string, payload?: object) =>
  ctx.app.inject({ method, url, headers: token ? bearer(token) : {}, ...(payload ? { payload } : {}) });

async function myLists(token: string, qs = '') {
  const res = await req('GET', `/v1/me/lists${qs}`, token);
  expectContract(res, 'GET', '/v1/me/lists', 200);
  return res.json().items as { id: string; kind: string; name: string | null; itemCount: number; containsVenue?: boolean }[];
}

describe('lists', () => {
  let wantId: string;
  let favId: string;
  let customId: string;

  it('every user starts with the two default lists', async () => {
    const lists = await myLists(alice);
    expect(lists.map((l) => [l.kind, l.name, l.itemCount])).toEqual([
      ['want_to_visit', null, 0],
      ['favorites', null, 0],
    ]);
    [wantId, favId] = lists.map((l) => l.id) as [string, string];
    expect(lists[0]).not.toHaveProperty('containsVenue');
  });

  it('needs sign-in', async () => {
    expectContract(await req('GET', '/v1/me/lists'), 'GET', '/v1/me/lists', 401);
    expectContract(await req('POST', '/v1/me/lists', undefined, { name: 'x' }), 'POST', '/v1/me/lists', 401);
  });

  it('creates, renames and validates own lists', async () => {
    const created = await req('POST', '/v1/me/lists', alice, { name: '  Дати  ' });
    expectContract(created, 'POST', '/v1/me/lists', 201);
    expect(created.json()).toMatchObject({ kind: 'custom', name: 'Дати', itemCount: 0 });
    customId = created.json().id;

    for (const payload of [{ name: '   ' }, { name: 'x'.repeat(81) }, {}, { name: 'ok', kind: 'favorites' }]) {
      expectContract(await req('POST', '/v1/me/lists', alice, payload), 'POST', '/v1/me/lists', 400);
    }

    const renamed = await req('PATCH', `/v1/me/lists/${customId}`, alice, { name: 'Срещи' });
    expectContract(renamed, 'PATCH', '/v1/me/lists/{listId}', 200);
    expect(renamed.json().name).toBe('Срещи');
    expect((await myLists(alice)).map((l) => l.name)).toEqual([null, null, 'Срещи']);
  });

  it('default lists cannot be renamed or deleted', async () => {
    const rename = await req('PATCH', `/v1/me/lists/${wantId}`, alice, { name: 'Мое' });
    expectContract(rename, 'PATCH', '/v1/me/lists/{listId}', 422);
    expect(rename.json().error.code).toBe('default_list_immutable');
    const del = await req('DELETE', `/v1/me/lists/${favId}`, alice);
    expectContract(del, 'DELETE', '/v1/me/lists/{listId}', 422);
  });

  it("other people's lists are 404", async () => {
    expectContract(await req('PATCH', `/v1/me/lists/${customId}`, bob, { name: 'mine' }), 'PATCH', '/v1/me/lists/{listId}', 404);
    expectContract(await req('DELETE', `/v1/me/lists/${customId}`, bob), 'DELETE', '/v1/me/lists/{listId}', 404);
    expectContract(await req('GET', `/v1/me/lists/${wantId}/venues`, bob), 'GET', '/v1/me/lists/{listId}/venues', 404);
    expectContract(
      await req('PUT', `/v1/me/lists/${wantId}/venues/${venues.a}`, bob),
      'PUT',
      '/v1/me/lists/{listId}/venues/{venueId}',
      404,
    );
    expectContract(
      await req('DELETE', `/v1/me/lists/${wantId}/venues/${venues.a}`, bob),
      'DELETE',
      '/v1/me/lists/{listId}/venues/{venueId}',
      404,
    );
    expect((await myLists(bob)).map((l) => l.id)).not.toContain(customId);
  });

  it('adds venues idempotently and lists them newest first', async () => {
    for (const v of [venues.a, venues.b, venues.c, venues.a]) {
      const res = await req('PUT', `/v1/me/lists/${wantId}/venues/${v}`, alice);
      expectContract(res, 'PUT', '/v1/me/lists/{listId}/venues/{venueId}', 204);
    }
    expectContract(
      await req('PUT', `/v1/me/lists/${wantId}/venues/${venues.hidden}`, alice),
      'PUT',
      '/v1/me/lists/{listId}/venues/{venueId}',
      404,
    );

    const page1 = await req('GET', `/v1/me/lists/${wantId}/venues?limit=2`, alice);
    expectContract(page1, 'GET', '/v1/me/lists/{listId}/venues', 200);
    expect(page1.json().items.map((v: { name: string }) => v.name)).toEqual(['Трето', 'Второ']);
    expect(page1.json().items[0].addedAt).toBeTruthy();
    expect(page1.json().items[0].coverPhoto).toBeNull();
    const page2 = await req('GET', `/v1/me/lists/${wantId}/venues?limit=2&cursor=${page1.json().nextCursor}`, alice);
    expect(page2.json().items.map((v: { name: string }) => v.name)).toEqual(['Първо']);
    expect(page2.json().items[0].cuisines[0].slug).toBe('bulgarian');
    expect(page2.json().nextCursor).toBeNull();
  });

  it('says which lists contain a venue, on the list sheet and the venue page', async () => {
    await req('PUT', `/v1/me/lists/${customId}/venues/${venues.a}`, alice);
    const lists = await myLists(alice, `?venueId=${venues.a}`);
    expect(lists.map((l) => [l.itemCount, l.containsVenue])).toEqual([
      [3, true],
      [0, false],
      [1, true],
    ]);
    expectContract(await req('GET', '/v1/me/lists?venueId=nope', alice), 'GET', '/v1/me/lists', 400);

    const venue = await req('GET', `/v1/venues/${venues.a}`, alice);
    expectContract(venue, 'GET', '/v1/venues/{venueId}', 200);
    expect(venue.json().myListIds).toEqual([wantId, customId]);
    const other = await req('GET', `/v1/venues/${venues.a}`, bob);
    expect(other.json().myListIds).toEqual([]);
    const anon = await req('GET', `/v1/venues/${venues.a}`);
    expect(anon.json()).not.toHaveProperty('myListIds');
  });

  it('removes venues idempotently', async () => {
    for (let i = 0; i < 2; i++) {
      const res = await req('DELETE', `/v1/me/lists/${wantId}/venues/${venues.b}`, alice);
      expectContract(res, 'DELETE', '/v1/me/lists/{listId}/venues/{venueId}', 204);
    }
    expect((await myLists(alice))[0]!.itemCount).toBe(2);
  });

  it('leaves out venues hidden after they were added', async () => {
    await ctx.db.query(`update restaurants set status = 'hidden' where id = $1`, [venues.c]);
    try {
      const res = await req('GET', `/v1/me/lists/${wantId}/venues`, alice);
      expect(res.json().items.map((v: { name: string }) => v.name)).toEqual(['Първо']);
      expect((await myLists(alice))[0]!.itemCount).toBe(1);
    } finally {
      await ctx.db.query(`update restaurants set status = 'active' where id = $1`, [venues.c]);
    }
  });

  it('deletes own lists', async () => {
    const del = await req('DELETE', `/v1/me/lists/${customId}`, alice);
    expectContract(del, 'DELETE', '/v1/me/lists/{listId}', 204);
    expect(await myLists(alice)).toHaveLength(2);
    expectContract(await req('DELETE', `/v1/me/lists/${customId}`, alice), 'DELETE', '/v1/me/lists/{listId}', 404);
  });

  it(`caps own lists at ${MAX_CUSTOM_LISTS}`, async () => {
    const carol = await signIn(ctx, 'carol@example.com', 'Carol');
    await ctx.db.query(
      `insert into lists (profile_id, kind, name)
       select id, 'custom', 'List ' || n from profiles, generate_series(1, $1) n where email = 'carol@example.com'`,
      [MAX_CUSTOM_LISTS - 1],
    );
    expectContract(await req('POST', '/v1/me/lists', carol, { name: 'Last' }), 'POST', '/v1/me/lists', 201);
    const over = await req('POST', '/v1/me/lists', carol, { name: 'One more' });
    expectContract(over, 'POST', '/v1/me/lists', 422);
    expect(over.json().error.code).toBe('list_limit_reached');
  });

  it(`caps a list at ${MAX_LIST_ITEMS} venues`, async () => {
    await ctx.db.query(
      `insert into restaurants (city_id, name, location)
       select 1, 'Bulk ' || n, st_makepoint(23.3, 42.7)::geography from generate_series(1, $1) n`,
      [MAX_LIST_ITEMS],
    );
    await ctx.db.query(
      `insert into list_items (list_id, restaurant_id)
       select $1, id from restaurants where name like 'Bulk %' order by name limit $2`,
      [favId, MAX_LIST_ITEMS - 1],
    );
    const ok = await req('PUT', `/v1/me/lists/${favId}/venues/${venues.a}`, alice);
    expectContract(ok, 'PUT', '/v1/me/lists/{listId}/venues/{venueId}', 204);
    // Already in the list: still fine when full.
    expectContract(await req('PUT', `/v1/me/lists/${favId}/venues/${venues.a}`, alice), 'PUT', '/v1/me/lists/{listId}/venues/{venueId}', 204);
    const full = await req('PUT', `/v1/me/lists/${favId}/venues/${venues.b}`, alice);
    expectContract(full, 'PUT', '/v1/me/lists/{listId}/venues/{venueId}', 422);
    expect(full.json().error.code).toBe('list_full');
  });
});
