import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, expectContract, insertVenue, setup, signIn, teardown, type TestContext } from './helpers.js';

// The venue is at 42.6977 N, 23.3219 E; 0.001° of latitude is about 111 m.
const VENUE = { lat: 42.6977, lng: 23.3219 };
const PATH = '/v1/reviews/{reviewId}/visit-verification';

/** A date `daysAgo` days before today in Bulgaria, as YYYY-MM-DD. */
function sofiaDate(daysAgo = 0): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Sofia' }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

let ctx: TestContext;
const logs: string[] = [];
let venueId: string;
let alice: string;
let bob: string;
let aliceReview: string;

beforeAll(async () => {
  ctx = await setup({ logger: { level: 'trace', stream: { write: (line: string) => void logs.push(line) } } });
  venueId = await insertVenue(ctx.db, { name: 'Механа', ...VENUE });
  alice = await signIn(ctx, 'alice@example.com', 'Alice');
  bob = await signIn(ctx, 'bob@example.com', 'Bob');
  const res = await ctx.app.inject({
    method: 'POST',
    url: `/v1/venues/${venueId}/reviews`,
    headers: bearer(alice),
    payload: { rating: 5, visitedOn: sofiaDate() },
  });
  aliceReview = res.json().id;
});
afterAll(() => teardown(ctx));

const verify = (token: string | null, reviewId: string, payload: object) =>
  ctx.app.inject({
    method: 'POST',
    url: `/v1/reviews/${reviewId}/visit-verification`,
    headers: token ? bearer(token) : {},
    payload,
  });

const errorCode = (res: { json(): { error: { code: string } } }) => res.json().error.code;

describe('visit verification', () => {
  it('needs sign-in, your own review and a valid body', async () => {
    expectContract(await verify(null, aliceReview, VENUE), 'POST', PATH, 401);
    expectContract(await verify(bob, aliceReview, VENUE), 'POST', PATH, 403);
    expectContract(await verify(alice, '00000000-0000-4000-8000-000000000000', VENUE), 'POST', PATH, 404);
    expectContract(await verify(alice, aliceReview, { lat: VENUE.lat }), 'POST', PATH, 400);
    expectContract(await verify(alice, aliceReview, { ...VENUE, accuracyM: -1 }), 'POST', PATH, 400);
    expectContract(await verify(alice, aliceReview, { ...VENUE, verified: true }), 'POST', PATH, 400);
    expectContract(await verify(alice, aliceReview, { lat: 91, lng: 0 }), 'POST', PATH, 400);
  });

  it('refuses an inaccurate location', async () => {
    const res = await verify(alice, aliceReview, { ...VENUE, accuracyM: 201 });
    expectContract(res, 'POST', PATH, 422);
    expect(errorCode(res)).toBe('location_inaccurate');
  });

  it('refuses a phone that is too far, without saying how far', async () => {
    // ~333 m away, even with the full accuracy allowance (150 + 150).
    const far = await verify(alice, aliceReview, { lat: VENUE.lat + 0.003, lng: VENUE.lng, accuracyM: 200 });
    expectContract(far, 'POST', PATH, 422);
    expect(errorCode(far)).toBe('too_far');
    expect(far.body).not.toMatch(/\d/);
    // ~222 m away with an exact fix is too far too.
    const near = await verify(alice, aliceReview, { lat: VENUE.lat + 0.002, lng: VENUE.lng });
    expect(errorCode(near)).toBe('too_far');
  });

  it('verifies a visit within the radius plus accuracy', async () => {
    const before = (await ctx.db.query(`select updated_at from reviews where id = $1`, [aliceReview])).rows[0].updated_at;
    // ~222 m away with a 100 m accuracy: 150 + 100 covers it.
    const res = await verify(alice, aliceReview, { lat: VENUE.lat + 0.00201234, lng: VENUE.lng, accuracyM: 100 });
    expectContract(res, 'POST', PATH, 200);
    expect(res.json()).toMatchObject({ id: aliceReview, isVerifiedVisit: true, rating: 5 });
    expect(res.body).not.toMatch(/visit_?verif|verifiedAt|method/i);

    const { rows } = await ctx.db.query(
      `select visit_verified_at, visit_verification_method, updated_at from reviews where id = $1`,
      [aliceReview],
    );
    expect(rows[0].visit_verified_at).toBeInstanceOf(Date);
    expect(rows[0].visit_verification_method).toBe('location');
    expect(rows[0].updated_at).toEqual(before); // not an edit

    // The coordinates are not logged.
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.join('\n')).not.toMatch(/42\.699|accuracyM/);
  });

  it('is idempotent once verified', async () => {
    const res = await verify(alice, aliceReview, { lat: 0, lng: 0 });
    expectContract(res, 'POST', PATH, 200);
    expect(res.json().isVerifiedVisit).toBe(true);
  });

  it('keeps the verification when the rating or text changes, clears it when the visit date does', async () => {
    const patch = (payload: object) =>
      ctx.app.inject({ method: 'PATCH', url: `/v1/reviews/${aliceReview}`, headers: bearer(alice), payload });

    const edit = await patch({ rating: 4, body: 'Still good', visitedOn: sofiaDate() });
    expectContract(edit, 'PATCH', '/v1/reviews/{reviewId}', 200);
    expect(edit.json().isVerifiedVisit).toBe(true);

    const sneaky = await patch({ isVerifiedVisit: false });
    expectContract(sneaky, 'PATCH', '/v1/reviews/{reviewId}', 400);

    const moved = await patch({ visitedOn: sofiaDate(1) });
    expect(moved.json().isVerifiedVisit).toBe(false);
    const { rows } = await ctx.db.query(
      `select visit_verified_at, visit_verification_method from reviews where id = $1`,
      [aliceReview],
    );
    expect(rows[0]).toEqual({ visit_verified_at: null, visit_verification_method: null });

    // Yesterday is still recent enough.
    const again = await verify(alice, aliceReview, VENUE);
    expect(again.json().isVerifiedVisit).toBe(true);
  });

  it('refuses a visit older than yesterday', async () => {
    await ctx.app.inject({
      method: 'PATCH',
      url: `/v1/reviews/${aliceReview}`,
      headers: bearer(alice),
      payload: { visitedOn: sofiaDate(2) },
    });
    const res = await verify(alice, aliceReview, VENUE);
    expectContract(res, 'POST', PATH, 422);
    expect(errorCode(res)).toBe('visit_too_old');
  });

  it('refuses a hidden review', async () => {
    const carol = await signIn(ctx, 'carol@example.com', 'Carol');
    const created = await ctx.app.inject({
      method: 'POST',
      url: `/v1/venues/${venueId}/reviews`,
      headers: bearer(carol),
      payload: { rating: 1, visitedOn: sofiaDate() },
    });
    await ctx.db.query(`update reviews set status = 'hidden' where id = $1`, [created.json().id]);
    const res = await verify(carol, created.json().id, VENUE);
    expectContract(res, 'POST', PATH, 422);
    expect(errorCode(res)).toBe('review_hidden');
  });

  it('counts a verified visit more in the venue score', async () => {
    await ctx.db.query(`update app_settings set value = 1 where key = 'min_reviews_for_score'`);
    const venue = await insertVenue(ctx.db, { name: 'Скара', ...VENUE });
    const review = async (token: string, rating: number) =>
      (
        await ctx.app.inject({
          method: 'POST',
          url: `/v1/venues/${venue}/reviews`,
          headers: bearer(token),
          payload: { rating, visitedOn: sofiaDate() },
        })
      ).json().id as string;
    const good = await review(alice, 5);
    await review(bob, 1);
    const score = async () => (await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venue}` })).json().score.value;
    expect(await score()).toBe(3); // both weigh 0.50
    expectContract(await verify(alice, good, VENUE), 'POST', PATH, 200);
    // (5 * 0.5 * 1.5 + 1 * 0.5) / (0.75 + 0.5) = 3.4
    expect(await score()).toBe(3.4);
  });
});
