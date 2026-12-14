import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, expectContract, insertVenue, setup, signIn, teardown, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await setup();
});
afterAll(() => teardown(ctx));

describe('profile', () => {
  it('updates only display name, avatar and locale', async () => {
    const token = await signIn(ctx, 'me@example.com');
    const res = await ctx.app.inject({
      method: 'PATCH',
      url: '/v1/me',
      headers: bearer(token),
      payload: { displayName: '  Иван ', locale: 'en' },
    });
    expectContract(res, 'PATCH', '/v1/me', 200);
    expect(res.json()).toMatchObject({ displayName: 'Иван', locale: 'en', avatarUrl: null });

    const sneaky = await ctx.app.inject({
      method: 'PATCH',
      url: '/v1/me',
      headers: bearer(token),
      payload: { trustWeight: 3 },
    });
    expectContract(sneaky, 'PATCH', '/v1/me', 400);
    const { rows } = await ctx.db.query(`select trust_weight from profiles where email = 'me@example.com'`);
    expect(rows[0].trust_weight).toBe(0.5); // the new-account weight, untouched
  });

  it('accepts only https avatar URLs', async () => {
    const token = await signIn(ctx, 'avatar@example.com');
    for (const avatarUrl of ['javascript:alert(1)', 'file:///etc/passwd', 'http://example.com/a.png']) {
      const res = await ctx.app.inject({ method: 'PATCH', url: '/v1/me', headers: bearer(token), payload: { avatarUrl } });
      expectContract(res, 'PATCH', '/v1/me', 400);
    }
    const ok = await ctx.app.inject({
      method: 'PATCH',
      url: '/v1/me',
      headers: bearer(token),
      payload: { avatarUrl: 'https://example.com/a.png' },
    });
    expectContract(ok, 'PATCH', '/v1/me', 200);
  });

  it('requires sign-in', async () => {
    expectContract(await ctx.app.inject({ method: 'GET', url: '/v1/me' }), 'GET', '/v1/me', 401);
  });

  it('lists my reviews and deletes the account with everything it wrote', async () => {
    const token = await signIn(ctx, 'gone@example.com', 'Gone');
    const venueId = await insertVenue(ctx.db, { name: 'Тест' });
    await ctx.app.inject({
      method: 'POST',
      url: `/v1/venues/${venueId}/reviews`,
      headers: bearer(token),
      payload: { rating: 4, visitedOn: '2026-01-10' },
    });
    const mine = await ctx.app.inject({ method: 'GET', url: '/v1/me/reviews', headers: bearer(token) });
    expectContract(mine, 'GET', '/v1/me/reviews', 200);
    expect(mine.json().items).toHaveLength(1);
    expect(mine.json().items[0].venue.name).toBe('Тест');

    const del = await ctx.app.inject({ method: 'DELETE', url: '/v1/me', headers: bearer(token) });
    expectContract(del, 'DELETE', '/v1/me', 204);
    const left = await ctx.db.query(
      `select (select count(*) from profiles where email = 'gone@example.com')::int as p,
              (select count(*) from reviews where restaurant_id = $1)::int as r`,
      [venueId],
    );
    expect(left.rows[0]).toEqual({ p: 0, r: 0 });
    const codes = await ctx.db.query(`select count(*)::int as n from auth_email_codes where email = 'gone@example.com'`);
    expect(codes.rows[0].n).toBe(0);
  });
});
