import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPool, withTransaction } from '../src/db.js';
import { encodeCursor } from '../src/lib/cursor.js';
import { buildApp } from '../src/app.js';
import { bearer, insertVenue, setup, signIn, teardown, testConfig, TEST_DATABASE_URL, type TestContext } from './helpers.js';

let ctx: TestContext;
let token: string;
let venueId: string;

beforeAll(async () => {
  ctx = await setup();
  token = await signIn(ctx, 'ana@example.com', 'Ана');
  venueId = await insertVenue(ctx.db, { name: 'Механа' });
});
afterAll(() => teardown(ctx));

const get = (url: string, headers = {}) => ctx.app.inject({ url, headers });

describe('input the database cannot take', () => {
  it('answers 400 to a NUL character', async () => {
    expect((await get('/v1/venues?q=a%00b')).statusCode).toBe(400);
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/v1/venues/${venueId}/reviews`,
      headers: bearer(token),
      payload: { rating: 4, body: 'Добре\u0000', visitedOn: '2026-01-05' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('validation_error');
  });

  it('answers 400 to a made-up cursor', async () => {
    const id = '00000000-0000-4000-8000-000000000000';
    expect((await get(`/v1/venues?city=sofia&cursor=${encodeCursor({ o: 1e300 })}`)).statusCode).toBe(400);
    const cursor = encodeCursor({ t: '9999-99-99T99:99:99.999999Z', id });
    expect((await get(`/v1/venues/${venueId}/reviews?cursor=${cursor}`)).statusCode).toBe(400);
    expect((await get(`/v1/me/reviews?cursor=${cursor}`, bearer(token))).statusCode).toBe(400);
  });
});

describe('the database connection', () => {
  it('survives losing an idle connection', async () => {
    const db = createPool(TEST_DATABASE_URL);
    const { rows } = await db.query<{ pid: number }>('select pg_backend_pid() as pid');
    await ctx.db.query('select pg_terminate_backend($1)', [rows[0]!.pid]);
    await new Promise((r) => setTimeout(r, 100));
    expect((await db.query('select 1 as one')).rows[0].one).toBe(1);
    await db.end();
  });

  it('reports the first error when a transaction loses its connection, and drops that connection', async () => {
    const db = createPool(TEST_DATABASE_URL);
    const failed = withTransaction(db, async (tx) => {
      const { rows } = await tx.query<{ pid: number }>('select pg_backend_pid() as pid');
      await ctx.db.query('select pg_terminate_backend($1)', [rows[0]!.pid]);
      await new Promise((r) => setTimeout(r, 100));
      throw new Error('the first problem');
    });
    await expect(failed).rejects.toThrow('the first problem');
    expect((await db.query('select 1 as one')).rows[0].one).toBe(1);
    await db.end();
  });
});

describe('sign-in emails', () => {
  it('can be asked for again at once when sending failed', async () => {
    let down = true;
    const mailer = {
      async sendSignInCode() {
        if (down) throw new Error('mail server is down');
      },
      async sendNotice() {},
    };
    const app = await buildApp({ cfg: testConfig(), db: ctx.db, storage: null, logger: false, mailer });
    try {
      const start = () => app.inject({ method: 'POST', url: '/v1/auth/email/start', payload: { email: 'bad-luck@example.com' } });
      expect((await start()).statusCode).toBe(500);
      down = false;
      expect((await start()).statusCode).toBe(202);
      expect((await start()).statusCode).toBe(429);
    } finally {
      await app.close();
    }
  });
});

describe('guessing codes while the mail server is down', () => {
  it('still runs into the limits', async () => {
    const email = 'victim@example.com';
    const tried: number[] = [];
    const mailer = {
      // Guesses arrive while the email is on its way, then sending fails.
      async sendSignInCode(_to: string, code: string) {
        const wrong = code === '000000' ? '000001' : '000000';
        for (let i = 0; i < 5; i++) {
          tried.push((await app.inject({ method: 'POST', url: '/v1/auth/email/verify', payload: { email, code: wrong } })).statusCode);
        }
        throw new Error('mail server is down');
      },
      async sendNotice() {},
    };
    const app = await buildApp({ cfg: testConfig(), db: ctx.db, storage: null, logger: false, mailer });
    try {
      const started: number[] = [];
      for (let i = 0; i < 7; i++) {
        started.push((await app.inject({ method: 'POST', url: '/v1/auth/email/start', payload: { email } })).statusCode);
      }
      expect(started).toEqual([500, 500, 500, 500, 500, 429, 429]);
      expect(tried.filter((s) => s === 400)).toHaveLength(15);
      expect(tried.filter((s) => s === 429)).toHaveLength(10);
    } finally {
      await app.close();
    }
  });
});

describe('rate limits', () => {
  it('count requests with a wrong token too', async () => {
    const app = await buildApp({ cfg: testConfig({ RATE_LIMIT_ENABLED: 'true' }), db: ctx.db, storage: null, logger: false });
    try {
      const res = await app.inject({ url: '/v1/cities', headers: bearer('nobody') });
      expect(res.statusCode).toBe(401);
      expect(res.headers['x-ratelimit-remaining']).toBe('299');
    } finally {
      await app.close();
    }
  });
});

describe('display names', () => {
  it('are one line with something to see', async () => {
    const put = (displayName: string) => ctx.app.inject({ method: 'PATCH', url: '/v1/me', headers: bearer(token), payload: { displayName } });
    for (const bad of ['Ана\nIBAN: BG00', '\u200b\u200d', 'A\u2028B', '\u3164']) expect((await put(bad)).statusCode, JSON.stringify(bad)).toBe(400);
    for (const good of ['Ана-Мария О’Нийл', '👩‍🍳', 'Ж']) expect((await put(good)).statusCode, good).toBe(200);
  });
});
