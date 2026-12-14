import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startJob } from '../src/lib/jobs.js';
import { recalculateTrustWeights } from '../src/lib/trust.js';
import { bearer, insertVenue, setup, signIn, teardown, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await setup();
});
afterAll(() => teardown(ctx));

/** A profile created `ageDays` ago. */
async function profile(email: string, ageDays: number): Promise<string> {
  const { rows } = await ctx.db.query<{ id: string }>(
    `insert into profiles (email, display_name, created_at) values ($1::text, $1::text, now() - make_interval(days => $2::int)) returning id`,
    [email, ageDays],
  );
  return rows[0]!.id;
}

/** `n` reviews by the profile on new venues; the first `verified` are verified visits. */
async function reviews(profileId: string, n: number, { verified = 0, status = 'published' } = {}): Promise<string[]> {
  const { rows } = await ctx.db.query<{ id: string }>(
    `with v as (
       insert into restaurants (city_id, name, location)
       select (select id from cities where slug = 'sofia'), 'Venue ' || g, st_makepoint(23.32, 42.69)::geography
       from generate_series(1, $2::int) g
       returning id
     ), numbered as (select id, row_number() over () as i from v)
     insert into reviews (restaurant_id, profile_id, rating, visited_on, status,
                          is_verified_visit, visit_verified_at, visit_verification_method)
     select id, $1, 4, '2026-11-01', $3, i <= $4, case when i <= $4 then now() end, case when i <= $4 then 'location' end
     from numbered
     returning id`,
    [profileId, n, status, verified],
  );
  return rows.map((r) => r.id);
}

async function moderation(profileId: string, restaurantId: string, action: 'hide' | 'restore', reviewId: string | null) {
  await ctx.db.query(
    `insert into moderation_actions (review_id, profile_id, restaurant_id, action, reason, explanation)
     values ($1, $2, $3, $4, $5, 'Test')`,
    [reviewId, profileId, restaurantId, action, action === 'hide' ? 'spam' : null],
  );
}

const weightOf = async (id: string) =>
  (await ctx.db.query<{ trust_weight: number }>(`select trust_weight from profiles where id = $1`, [id])).rows[0]!
    .trust_weight;

describe('trust weight', () => {
  it('starts at the new-account weight', async () => {
    await signIn(ctx, 'fresh@example.com', 'Fresh');
    const { rows } = await ctx.db.query(`select trust_weight from profiles where email = 'fresh@example.com'`);
    expect(rows[0].trust_weight).toBe(0.5);
  });

  it('grows with account age, history and verified visits, and drops for hidden reviews', async () => {
    const ids = {
      newcomer: await profile('newcomer@example.com', 0),
      halfMonth: await profile('half@example.com', 15),
      month: await profile('month@example.com', 30),
      some: await profile('some@example.com', 60),
      veteran: await profile('veteran@example.com', 400),
      hidden: await profile('hidden@example.com', 60),
      deletedHidden: await profile('deleted@example.com', 60),
      restored: await profile('restored@example.com', 60),
      pinned: await profile('pinned@example.com', 400),
    };
    await reviews(ids.some, 10, { verified: 5 });
    await reviews(ids.veteran, 25, { verified: 12 });
    await reviews(ids.pinned, 25, { verified: 12 });
    await ctx.db.query(`update profiles set trust_weight = 0.3, trust_weight_locked = true where id = $1`, [ids.pinned]);

    // One review hidden now, one hidden and then deleted by its author.
    const [hiddenReview] = await reviews(ids.hidden, 1, { status: 'hidden' });
    const hiddenVenue = (await ctx.db.query(`select restaurant_id from reviews where id = $1`, [hiddenReview])).rows[0]
      .restaurant_id;
    await moderation(ids.hidden, hiddenVenue, 'hide', hiddenReview!);
    const [gone] = await reviews(ids.deletedHidden, 1, { status: 'hidden' });
    const goneVenue = (await ctx.db.query(`select restaurant_id from reviews where id = $1`, [gone])).rows[0].restaurant_id;
    await moderation(ids.deletedHidden, goneVenue, 'hide', gone!);
    await ctx.db.query(`delete from reviews where id = $1`, [gone]); // moderation_actions.review_id -> null
    // Hidden, then restored: no penalty.
    const [back] = await reviews(ids.restored, 1);
    const backVenue = (await ctx.db.query(`select restaurant_id from reviews where id = $1`, [back])).rows[0].restaurant_id;
    await moderation(ids.restored, backVenue, 'hide', back!);
    await moderation(ids.restored, backVenue, 'restore', back!);

    const changed = await recalculateTrustWeights(ctx.db);
    expect(await weightOf(ids.newcomer)).toBe(0.5);
    expect(await weightOf(ids.halfMonth)).toBe(0.75);
    expect(await weightOf(ids.month)).toBe(1);
    expect(await weightOf(ids.some)).toBe(1.75); // 0.5 + 0.5 + 1.0 * 10/20 + 0.5 * 5/10
    expect(await weightOf(ids.veteran)).toBe(2.5); // the ceiling
    expect(await weightOf(ids.hidden)).toBe(0.5); // 1.0 - 0.5
    expect(await weightOf(ids.deletedHidden)).toBe(0.5); // deleting doesn't shed the penalty
    expect(await weightOf(ids.restored)).toBe(1.05); // 1.0 + 1.0 * 1/20
    expect(await weightOf(ids.pinned)).toBe(0.3);
    // Only rows whose value differs are written: not the pinned one, nor those
    // that end at the new-account 0.50 they started with.
    expect(changed).toBe(5);
    expect(await recalculateTrustWeights(ctx.db)).toBe(0);

    const { rows } = await ctx.db.query(`select trust_recalculated_at from profiles where id = any($1::uuid[])`, [
      [ids.month, ids.pinned],
    ]);
    expect(rows.filter((r) => r.trust_recalculated_at !== null)).toHaveLength(1);
  });

  it('clamps to the floor and follows the settings', async () => {
    const id = await profile('twice@example.com', 60);
    for (const status of ['hidden', 'hidden', 'hidden']) await reviews(id, 1, { status });
    await recalculateTrustWeights(ctx.db);
    expect(await weightOf(id)).toBe(0.1); // 1.0 - 3 * 0.5, clamped

    await ctx.db.query(`update app_settings set value = 1 where key = 'trust_age_bonus'`);
    await ctx.db.query(`update app_settings set value = 0 where key = 'trust_hidden_penalty'`);
    try {
      await recalculateTrustWeights(ctx.db);
      expect(await weightOf(id)).toBe(1.5);
      const month = (await ctx.db.query(`select id from profiles where email = 'month@example.com'`)).rows[0].id;
      expect(await weightOf(month)).toBe(1.5);
    } finally {
      await ctx.db.query(`update app_settings set value = 0.5 where key in ('trust_age_bonus', 'trust_hidden_penalty')`);
      await recalculateTrustWeights(ctx.db);
    }
  });

  it('skips the run while another one holds the lock', async () => {
    const other = await ctx.db.connect();
    try {
      await other.query('begin');
      await other.query('select pg_advisory_xact_lock(727275)');
      expect(await recalculateTrustWeights(ctx.db)).toBeNull();
      await other.query('rollback');
      expect(await recalculateTrustWeights(ctx.db)).toBe(0);
    } finally {
      other.release();
    }
  });

  it('moves the venue score', async () => {
    await ctx.db.query(`update app_settings set value = 1 where key = 'min_reviews_for_score'`);
    const venueId = await insertVenue(ctx.db, { name: 'Тежест' });
    const old = await profile('old-hand@example.com', 90);
    const fresh = await profile('new-hand@example.com', 0);
    await ctx.db.query(
      `insert into reviews (restaurant_id, profile_id, rating, visited_on) values ($1, $2, 5, '2026-11-01'), ($1, $3, 1, '2026-11-01')`,
      [venueId, old, fresh],
    );
    const score = async () =>
      (await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}` })).json().score.value as number;
    expect(await score()).toBe(3); // both start at 0.50
    await recalculateTrustWeights(ctx.db);
    // old 0.5 + 0.5 + 1.0/20 = 1.05, new 0.5 + 1.0/20 = 0.55: (5 * 1.05 + 1 * 0.55) / 1.6
    expect(await score()).toBe(3.63);
    await ctx.db.query(`update app_settings set value = 3 where key = 'min_reviews_for_score'`);
  });

  it('is never in an API response', async () => {
    const token = await signIn(ctx, 'private@example.com', 'Private');
    const venueId = await insertVenue(ctx.db, { name: 'Скрито' });
    const created = await ctx.app.inject({
      method: 'POST',
      url: `/v1/venues/${venueId}/reviews`,
      headers: bearer(token),
      payload: { rating: 4, visitedOn: '2026-12-01' },
    });
    const responses = [
      created,
      await ctx.app.inject({ method: 'GET', url: '/v1/me', headers: bearer(token) }),
      await ctx.app.inject({ method: 'GET', url: '/v1/me/reviews', headers: bearer(token) }),
      await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}/reviews` }),
      await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}` }),
      await ctx.app.inject({
        method: 'PATCH',
        url: `/v1/reviews/${created.json().id}`,
        headers: bearer(token),
        payload: { rating: 5 },
      }),
    ];
    for (const res of responses) {
      expect(res.statusCode).toBeLessThan(300);
      expect(res.body).not.toMatch(/trust|weight|visit_?verif/i);
    }
  });
});

describe('startJob', () => {
  it('runs after the first delay, then repeatedly, never overlapping, logging errors', async () => {
    vi.useFakeTimers();
    try {
      let running = 0;
      let maxRunning = 0;
      let runs = 0;
      const errors: unknown[] = [];
      const stop = startJob({
        name: 'test',
        everyMs: 1000,
        firstRunAfterMs: 10,
        log: { error: (obj: unknown) => void errors.push(obj) } as never,
        run: async () => {
          runs++;
          running++;
          maxRunning = Math.max(maxRunning, running);
          await new Promise((r) => setTimeout(r, 2500)); // longer than everyMs
          running--;
          if (runs === 2) throw new Error('boom');
        },
      });
      await vi.advanceTimersByTimeAsync(9);
      expect(runs).toBe(0);
      await vi.advanceTimersByTimeAsync(1);
      expect(runs).toBe(1);
      await vi.advanceTimersByTimeAsync(2500 + 1000); // first run ends, second starts
      expect(runs).toBe(2);
      await vi.advanceTimersByTimeAsync(2500 + 1000); // second fails, third still starts
      expect(runs).toBe(3);
      expect(errors).toHaveLength(1);
      expect(maxRunning).toBe(1);
      stop();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(runs).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
