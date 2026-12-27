import 'server-only';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import createClient from 'openapi-fetch';
import { cache } from 'react';
import type { paths } from '@mestni/api-contract';
import type { Locale } from '@/i18n/strings';
import { ApiError } from '@/lib/errors';
import type { Me } from '@/lib/types';
import { apiUrl } from './env';
import { href, withQuery } from './routes';
import { SESSION_COOKIE } from './session';

/**
 * The visitor's own address and browser, passed on so the API's per-visitor
 * rate limits don't count the whole site as one person. The API believes
 * X-Forwarded-For only with TRUST_PROXY=true (see docs/web.md).
 */
export async function visitorHeaders(): Promise<Record<string, string>> {
  const h = await headers();
  const out: Record<string, string> = {};
  const ip = h.get('x-forwarded-for');
  if (ip) out['x-forwarded-for'] = ip;
  const ua = h.get('user-agent');
  if (ua) out['user-agent'] = ua;
  return out;
}

export async function sessionToken(): Promise<string | null> {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

/** For everything but uploads, which take as long as the picture needs. */
export const API_TIMEOUT_MS = 15_000;

type Client = ReturnType<typeof createClient<paths>>;

async function client(token: string | null): Promise<Client> {
  return createClient<paths>({
    baseUrl: apiUrl(),
    cache: 'no-store',
    // An API that hangs should give the error page, not a page that never comes.
    fetch: (req) => fetch(req, { signal: AbortSignal.timeout(API_TIMEOUT_MS) }),
    headers: { ...(await visitorHeaders()), ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
}

type Result<T> = { data?: T; error?: unknown; response: Response };

async function unwrap<T>(request: Promise<Result<T>>): Promise<T> {
  let result: Result<T>;
  try {
    result = await request;
  } catch (err) {
    throw ApiError.network(err);
  }
  if (result.error !== undefined || !result.response.ok) throw ApiError.from(result.error, result.response);
  return result.data as T;
}

/** Call the API as a visitor who isn't signed in. */
export async function publicCall<T>(fn: (api: Client) => Promise<Result<T>>): Promise<T> {
  return unwrap(fn(await client(null)));
}

/**
 * Call the API as the signed-in person when there is one. For public pages:
 * the API refuses an expired token even there, so then ask again without it.
 */
export async function viewerCall<T>(fn: (api: Client) => Promise<Result<T>>): Promise<T> {
  const token = await sessionToken();
  if (!token) return publicCall(fn);
  try {
    return await unwrap(fn(await client(token)));
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return publicCall(fn);
    throw err;
  }
}

/** Call the API as the signed-in person; throws ApiError `unauthorized` when there is none. */
export async function authedCall<T>(fn: (api: Client) => Promise<Result<T>>): Promise<T> {
  const token = await sessionToken();
  if (!token) throw new ApiError(401, 'unauthorized', 'Not signed in');
  return unwrap(fn(await client(token)));
}

/** For pages with a "next page" link: an old or edited one starts over at `first` instead of failing. */
export async function pageOr<T>(cursor: string | undefined, first: string, load: Promise<T>): Promise<T> {
  try {
    return await load;
  } catch (err) {
    if (cursor && err instanceof ApiError && err.status === 400) redirect(first);
    throw err;
  }
}

/** The signed-in person, or null. Asked at most once per page. */
export const getMe = cache(async (): Promise<Me | null> => {
  if (!(await sessionToken())) return null;
  try {
    return await authedCall((api) => api.GET('/v1/me'));
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
});

/** For pages only signed-in people can see: everyone else signs in and comes back to `path`. */
export async function requireMe(locale: Locale, path: string): Promise<Me> {
  const me = await getMe();
  if (!me) redirect(signInHref(locale, path));
  return me;
}

export function signInHref(locale: Locale, path: string): string {
  return withQuery(href(locale, '/sign-in'), { next: href(locale, path) });
}
