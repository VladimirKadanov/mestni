import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, expectContract, setup, teardown, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await setup();
});
afterAll(() => teardown(ctx));

const start = (email: string) => ctx.app.inject({ method: 'POST', url: '/v1/auth/email/start', payload: { email } });
const verify = (email: string, code: string) =>
  ctx.app.inject({ method: 'POST', url: '/v1/auth/email/verify', payload: { email, code } });

describe('email-code sign-in', () => {
  it('signs up a new user, creates default lists, and returns a working token', async () => {
    const res = await start('Ana@Example.com');
    expectContract(res, 'POST', '/v1/auth/email/start', 202);
    const code = ctx.sentCodes.get('ana@example.com')!;
    expect(code).toMatch(/^\d{6}$/);

    const v = await verify('ana@example.com', code);
    expectContract(v, 'POST', '/v1/auth/email/verify', 200);
    const body = v.json();
    expect(body.isNewUser).toBe(true);
    expect(body.user.email).toBe('ana@example.com');

    const lists = await ctx.db.query(`select kind from lists where profile_id = $1 order by kind`, [body.user.id]);
    expect(lists.rows.map((r) => r.kind)).toEqual(['favorites', 'want_to_visit']);

    const me = await ctx.app.inject({ method: 'GET', url: '/v1/me', headers: bearer(body.token) });
    expectContract(me, 'GET', '/v1/me', 200);
  });

  it('signs an existing user in again without creating a second account', async () => {
    await ctx.db.query(`update auth_email_codes set created_at = now() - interval '2 minutes'`);
    await start('ana@example.com');
    const v = await verify('ana@example.com', ctx.sentCodes.get('ana@example.com')!);
    expect(v.json().isNewUser).toBe(false);
    const { rows } = await ctx.db.query(`select count(*)::int as n from profiles where email = 'ana@example.com'`);
    expect(rows[0].n).toBe(1);
  });

  it('codes are single use', async () => {
    await start('once@example.com');
    const code = ctx.sentCodes.get('once@example.com')!;
    expect((await verify('once@example.com', code)).statusCode).toBe(200);
    const again = await verify('once@example.com', code);
    expectContract(again, 'POST', '/v1/auth/email/verify', 400);
    expect(again.json().error.code).toBe('invalid_code');
  });

  it('asks the user to wait before sending another code', async () => {
    await start('wait@example.com');
    const res = await start('wait@example.com');
    expectContract(res, 'POST', '/v1/auth/email/start', 429);
    expect(res.headers['retry-after']).toBeDefined();
  });

  it('burns the code after 5 wrong attempts', async () => {
    await start('guess@example.com');
    const real = ctx.sentCodes.get('guess@example.com')!;
    const wrong = real === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i++) {
      expect((await verify('guess@example.com', wrong)).json().error.code).toBe('invalid_code');
    }
    expect((await verify('guess@example.com', wrong)).json().error.code).toBe('code_attempts_exceeded');
    expect((await verify('guess@example.com', real)).json().error.code).toBe('invalid_code');
  });

  it('rejects expired codes', async () => {
    await start('late@example.com');
    await ctx.db.query(`update auth_email_codes set expires_at = now() - interval '1 second' where email = 'late@example.com'`);
    expect((await verify('late@example.com', ctx.sentCodes.get('late@example.com')!)).json().error.code).toBe(
      'invalid_code',
    );
  });

  it('accepts the fixed code of a configured test account without sending mail', async () => {
    const res = await start('review@mestni.test');
    expect(res.statusCode).toBe(202);
    expect(ctx.sentCodes.has('review@mestni.test')).toBe(false);
    expect((await verify('review@mestni.test', '123456')).statusCode).toBe(200);
    expect((await verify('review@mestni.test', '654321')).statusCode).toBe(400);
  });

  it('validates input', async () => {
    const res = await start('not-an-email');
    expectContract(res, 'POST', '/v1/auth/email/start', 400);
    expect(res.json().error.code).toBe('validation_error');
  });

  it('logout ends the session; a bad token is 401 even on public routes', async () => {
    await start('bye@example.com');
    const token = (await verify('bye@example.com', ctx.sentCodes.get('bye@example.com')!)).json().token;
    const out = await ctx.app.inject({ method: 'POST', url: '/v1/auth/logout', headers: bearer(token) });
    expectContract(out, 'POST', '/v1/auth/logout', 204);
    const me = await ctx.app.inject({ method: 'GET', url: '/v1/me', headers: bearer(token) });
    expectContract(me, 'GET', '/v1/me', 401);
    const cities = await ctx.app.inject({ method: 'GET', url: '/v1/cities', headers: bearer(token) });
    expect(cities.statusCode).toBe(401);
  });
});
