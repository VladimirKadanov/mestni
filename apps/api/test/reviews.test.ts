import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, expectContract, insertVenue, setup, signIn, teardown, type TestContext } from './helpers.js';

let ctx: TestContext;
let venueId: string;
let alice: string;
let bob: string;

beforeAll(async () => {
  ctx = await setup();
  venueId = await insertVenue(ctx.db, { name: 'Ресторант' });
  alice = await signIn(ctx, 'alice@example.com', 'Alice');
  bob = await signIn(ctx, 'bob@example.com', 'Bob');
});
afterAll(() => teardown(ctx));

const post = (token: string, payload: object, id = venueId) =>
  ctx.app.inject({ method: 'POST', url: `/v1/venues/${id}/reviews`, headers: bearer(token), payload });

describe('reviews', () => {
  let aliceReviewId: string;

  it('creates a review; the client cannot mark it verified', async () => {
    const res = await post(alice, { rating: 4, body: 'Много вкусно', visitedOn: '2026-12-01' });
    expectContract(res, 'POST', '/v1/venues/{venueId}/reviews', 201);
    expect(res.json()).toMatchObject({ rating: 4, isVerifiedVisit: false, author: { displayName: 'Alice', reviewCount: 1 } });
    aliceReviewId = res.json().id;

    const cheat = await post(bob, { rating: 5, visitedOn: '2026-12-01', isVerifiedVisit: true });
    expectContract(cheat, 'POST', '/v1/venues/{venueId}/reviews', 400);
  });

  it('refuses a second review of the same venue', async () => {
    const res = await post(alice, { rating: 1, visitedOn: '2026-12-02' });
    expectContract(res, 'POST', '/v1/venues/{venueId}/reviews', 409);
    expect(res.json().error.code).toBe('review_exists');
  });

  it('validates rating, length and visit date', async () => {
    expect((await post(bob, { rating: 6, visitedOn: '2026-12-01' })).statusCode).toBe(400);
    expect((await post(bob, { rating: 3, visitedOn: '2026-12-01', body: 'x'.repeat(4001) })).statusCode).toBe(400);
    expect((await post(bob, { rating: 3, visitedOn: '2999-01-01' })).statusCode).toBe(400);
    expect((await post(bob, { rating: 3, visitedOn: '2026-02-30' })).statusCode).toBe(400);
  });

  it('needs a display name first', async () => {
    const noName = await signIn(ctx, 'noname@example.com');
    const res = await post(noName, { rating: 3, visitedOn: '2026-12-01' });
    expectContract(res, 'POST', '/v1/venues/{venueId}/reviews', 422);
    expect(res.json().error.code).toBe('display_name_required');
  });

  it('needs sign-in and an existing venue', async () => {
    const anon = await ctx.app.inject({
      method: 'POST',
      url: `/v1/venues/${venueId}/reviews`,
      payload: { rating: 3, visitedOn: '2026-12-01' },
    });
    expectContract(anon, 'POST', '/v1/venues/{venueId}/reviews', 401);
    const missing = await post(bob, { rating: 3, visitedOn: '2026-12-01' }, '00000000-0000-4000-8000-000000000000');
    expectContract(missing, 'POST', '/v1/venues/{venueId}/reviews', 404);
  });

  it('lists reviews newest first with a cursor', async () => {
    await post(bob, { rating: 2, visitedOn: '2026-12-03' });
    const page1 = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}/reviews?limit=1` });
    expectContract(page1, 'GET', '/v1/venues/{venueId}/reviews', 200);
    expect(page1.json().items[0].author.displayName).toBe('Bob');
    const page2 = await ctx.app.inject({
      method: 'GET',
      url: `/v1/venues/${venueId}/reviews?limit=1&cursor=${page1.json().nextCursor}`,
    });
    expect(page2.json().items[0].author.displayName).toBe('Alice');
    expect(page2.json().nextCursor).toBeNull();
  });

  it('only the author can edit or delete', async () => {
    const byBob = await ctx.app.inject({
      method: 'PATCH',
      url: `/v1/reviews/${aliceReviewId}`,
      headers: bearer(bob),
      payload: { rating: 1 },
    });
    expectContract(byBob, 'PATCH', '/v1/reviews/{reviewId}', 403);

    const edit = await ctx.app.inject({
      method: 'PATCH',
      url: `/v1/reviews/${aliceReviewId}`,
      headers: bearer(alice),
      payload: { rating: 5 },
    });
    expectContract(edit, 'PATCH', '/v1/reviews/{reviewId}', 200);
    expect(edit.json()).toMatchObject({ rating: 5, body: 'Много вкусно' });

    const delByBob = await ctx.app.inject({ method: 'DELETE', url: `/v1/reviews/${aliceReviewId}`, headers: bearer(bob) });
    expectContract(delByBob, 'DELETE', '/v1/reviews/{reviewId}', 403);
  });
});

describe('paging when reviews share a timestamp', () => {
  it('returns every review exactly once', async () => {
    const venue = await insertVenue(ctx.db, { name: 'Same instant' });
    // One transaction, so all rows get the same now() down to the microsecond.
    await ctx.db.query(
      `insert into profiles (email, display_name) select 'same' || g || '@example.com', 'S' || g from generate_series(1, 7) g`,
    );
    await ctx.db.query(
      `insert into reviews (restaurant_id, profile_id, rating, visited_on)
       select $1, id, 4, '2026-12-01' from profiles where email like 'same%'`,
      [venue],
    );
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const res: Awaited<ReturnType<typeof ctx.app.inject>> = await ctx.app.inject({
        method: 'GET',
        url: `/v1/venues/${venue}/reviews?limit=2${cursor ? `&cursor=${cursor}` : ''}`,
      });
      expectContract(res, 'GET', '/v1/venues/{venueId}/reviews', 200);
      seen.push(...res.json().items.map((r: { id: string }) => r.id));
      cursor = res.json().nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(7);
    expect(new Set(seen).size).toBe(7);
  });
});

describe('weighted score', () => {
  it('stays hidden below the minimum number of reviews', async () => {
    // Alice 5, Bob 2: two reviews, minimum is 3.
    const v = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}` });
    expectContract(v, 'GET', '/v1/venues/{venueId}', 200);
    expect(v.json().score).toEqual({ value: null, reviewCount: 2 });
    const list = await ctx.app.inject({ method: 'GET', url: '/v1/venues?q=restorant' });
    expect(list.json().items[0].score).toEqual({ value: null, reviewCount: 2 });

    await post(await signIn(ctx, 'third@example.com', 'Third'), { rating: 5, visitedOn: '2026-12-01' });
    const shown = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}` });
    expect(shown.json().score).toEqual({ value: 4, reviewCount: 3 }); // (5 + 2 + 5) / 3
    await ctx.db.query(`delete from reviews where profile_id = (select id from profiles where email = 'third@example.com')`);
    // The rest of this block checks the formula on two reviews.
    await ctx.db.query(`update app_settings set value = 1 where key = 'min_reviews_for_score'`);
  });

  it('is the plain average when all weights are 1', async () => {
    // New accounts start at 0.50 (docs/score.md); pin both to 1 for this check.
    await ctx.db.query(`update profiles set trust_weight = 1 where email in ('alice@example.com', 'bob@example.com')`);
    // Alice 5, Bob 2
    const v = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}` });
    expect(v.json().score).toEqual({ value: 3.5, reviewCount: 2 });
  });

  it('weights by reviewer trust and verified visits', async () => {
    await ctx.db.query(`update profiles set trust_weight = 2 where email = 'alice@example.com'`);
    await ctx.db.query(`update reviews set is_verified_visit = true, visit_verified_at = now(), visit_verification_method = 'manual'
                         where profile_id = (select id from profiles where email = 'bob@example.com')`);
    // (5*2*1 + 2*1*1.5) / (2 + 1.5) = 13 / 3.5 = 3.714...
    const v = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}` });
    expect(v.json().score.value).toBe(3.71);
  });

  it('ranks a venue with many good reviews above one with a single perfect review', async () => {
    const lucky = await insertVenue(ctx.db, { name: 'Едно ревю' });
    const solid = await insertVenue(ctx.db, { name: 'Много ревюта' });
    const plain = await insertVenue(ctx.db, { name: 'Средно' });
    await post(await signIn(ctx, 'once@example.com', 'Once'), { rating: 5, visitedOn: '2026-12-01' }, lucky);
    for (let i = 0; i < 8; i++) {
      const t = await signIn(ctx, `fan${i}@example.com`, `Fan ${i}`);
      await post(t, { rating: 5 - (i % 2), visitedOn: '2026-12-01' }, solid); // 4.5 average
      await post(t, { rating: 3, visitedOn: '2026-12-01' }, plain); // keeps the city average realistic
    }
    const top = await ctx.app.inject({ method: 'GET', url: '/v1/venues?sort=top&limit=50' });
    const order = top.json().items.map((v: { name: string }) => v.name);
    expect(order.indexOf('Едно ревю')).toBeGreaterThan(-1);
    expect(order.indexOf('Много ревюта')).toBeLessThan(order.indexOf('Едно ревю'));
  });
});

describe('reports', () => {
  it('accepts one report per review per user, never on your own', async () => {
    const reviewId = (
      await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}/reviews` })
    ).json().items.find((r: { author: { displayName: string } }) => r.author.displayName === 'Bob').id;
    const url = `/v1/reviews/${reviewId}/reports`;

    const ok = await ctx.app.inject({ method: 'POST', url, headers: bearer(alice), payload: { reason: 'fake' } });
    expectContract(ok, 'POST', '/v1/reviews/{reviewId}/reports', 201);
    expect(ok.json()).toMatchObject({ reason: 'fake', status: 'open' });

    const twice = await ctx.app.inject({ method: 'POST', url, headers: bearer(alice), payload: { reason: 'spam' } });
    expectContract(twice, 'POST', '/v1/reviews/{reviewId}/reports', 409);

    const own = await ctx.app.inject({ method: 'POST', url, headers: bearer(bob), payload: { reason: 'spam' } });
    expectContract(own, 'POST', '/v1/reviews/{reviewId}/reports', 422);

    const bad = await ctx.app.inject({ method: 'POST', url, headers: bearer(bob), payload: { reason: 'boring' } });
    expectContract(bad, 'POST', '/v1/reviews/{reviewId}/reports', 400);
  });

  it('deleting a review updates the author count', async () => {
    const mine = await ctx.app.inject({ method: 'GET', url: '/v1/me/reviews', headers: bearer(bob) });
    const id = mine.json().items[0].id;
    const del = await ctx.app.inject({ method: 'DELETE', url: `/v1/reviews/${id}`, headers: bearer(bob) });
    expectContract(del, 'DELETE', '/v1/reviews/{reviewId}', 204);
    const me = await ctx.app.inject({ method: 'GET', url: '/v1/me', headers: bearer(bob) });
    expect(me.json().reviewCount).toBe(0);
  });
});
