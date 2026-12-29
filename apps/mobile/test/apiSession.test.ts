import createClient from 'openapi-fetch';
import type { paths } from '@mestni/api-contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { authHeaders, authMiddleware, setApiToken, setUnauthorizedHandler } from '@/lib/apiSession';

/** Expo's fetch on phones answers with its own class: same members, but not an `instanceof Response`. */
function phoneResponse(status: number, body: unknown) {
  const real = new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  return {
    status,
    ok: real.ok,
    headers: real.headers,
    json: () => real.json(),
    text: () => real.text(),
  } as unknown as Response;
}

function client(answer: (request: Request) => Response | Promise<Response>) {
  const fetch = vi.fn(async (request: Request) => answer(request));
  const api = createClient<paths>({ baseUrl: 'http://api.test', fetch });
  api.use(authMiddleware);
  return { api, fetch };
}

describe('requests of the session', () => {
  afterEach(() => {
    setApiToken(null);
    setUnauthorizedHandler(null);
  });

  it('accepts the response class of Expo fetch', async () => {
    const { api } = client(() => phoneResponse(200, { items: [1] }));
    expect((await api.GET('/v1/cities')).data).toEqual({ items: [1] });
  });

  it('sends the token, unless the request brings its own', async () => {
    const { api, fetch } = client(() => phoneResponse(200, {}));
    await api.GET('/v1/cities');
    expect(fetch.mock.calls[0]![0].headers.has('Authorization')).toBe(false);
    setApiToken('one');
    expect(authHeaders()).toEqual({ Authorization: 'Bearer one' });
    await api.GET('/v1/me');
    expect(fetch.mock.calls[1]![0].headers.get('Authorization')).toBe('Bearer one');
    await api.POST('/v1/auth/logout', { headers: { Authorization: 'Bearer old' } });
    expect(fetch.mock.calls[2]![0].headers.get('Authorization')).toBe('Bearer old');
  });

  it('ends the session on a 401, but not on a late one for an earlier session', async () => {
    const ended = vi.fn();
    setUnauthorizedHandler(ended);
    setApiToken('one');
    const { api } = client(() => phoneResponse(401, { error: { code: 'unauthorized' } }));
    await api.GET('/v1/me');
    expect(ended).toHaveBeenCalledTimes(1);

    const late = client(() => {
      setApiToken('two');
      return phoneResponse(401, {});
    });
    await late.api.GET('/v1/me');
    expect(ended).toHaveBeenCalledTimes(1);
  });
});
