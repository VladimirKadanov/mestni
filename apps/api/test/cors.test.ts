import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setup, teardown, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await setup();
});
afterAll(() => teardown(ctx));

const preflight = (url: string, method: string, origin = 'http://localhost:8081') =>
  ctx.app.inject({
    method: 'OPTIONS',
    url,
    headers: {
      origin,
      'access-control-request-method': method,
      'access-control-request-headers': 'authorization,content-type',
    },
  });

describe('CORS', () => {
  it.each([
    ['PATCH', '/v1/me'],
    ['DELETE', '/v1/me'],
    ['PATCH', '/v1/reviews/00000000-0000-4000-8000-000000000000'],
    ['DELETE', '/v1/reviews/00000000-0000-4000-8000-000000000000'],
    ['POST', '/v1/auth/email/start'],
  ])('allows %s %s from a configured origin', async (method, url) => {
    const res = await preflight(url, method);
    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:8081');
    expect(String(res.headers['access-control-allow-methods'])).toContain(method);
  });

  it('does not allow other origins', async () => {
    const res = await preflight('/v1/me', 'PATCH', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
