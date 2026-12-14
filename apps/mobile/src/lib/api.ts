import Constants from 'expo-constants';
import createClient, { type Middleware } from 'openapi-fetch';
import type { paths } from '@mestni/api-contract';
import { resolveApiUrl } from './apiUrl';
import { ApiError } from './errors';

export const API_URL = resolveApiUrl(process.env.EXPO_PUBLIC_API_URL, Constants.expoConfig?.hostUri, __DEV__);

/** The typed client. Use it through `call()` so failures become ApiError. */
export const api = createClient<paths>({ baseUrl: API_URL });

let currentToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

/** The auth provider keeps this in sync with the stored session. */
export function setApiToken(token: string | null): void {
  currentToken = token;
}

/**
 * The session's Authorization header, for requests made outside the client,
 * e.g. an image source that needs it (claim proofs, admins only).
 */
export function authHeaders(): Record<string, string> {
  return currentToken ? { Authorization: `Bearer ${currentToken}` } : {};
}

/** Called when a signed-in request gets 401: the session is gone, sign out locally. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

const auth: Middleware = {
  onRequest({ request }) {
    if (currentToken) request.headers.set('Authorization', `Bearer ${currentToken}`);
    request.headers.set('Accept', 'application/json');
    return request;
  },
  onResponse({ request, response }) {
    if (response.status === 401 && request.headers.has('Authorization')) onUnauthorized?.();
    return response;
  },
};
api.use(auth);

type Result<T> = { data?: T; error?: unknown; response: Response };

/**
 * Await an openapi-fetch call and return its data, or throw an ApiError
 * with the server's error code (or `network_error` when there was no answer).
 *
 *     const venue = await call(api.GET('/v1/venues/{venueId}', { params: { path: { venueId } } }));
 */
export async function call<T>(request: Promise<Result<T>>): Promise<T> {
  let result: Result<T>;
  try {
    result = await request;
  } catch (err) {
    throw ApiError.network(err);
  }
  if (result.error !== undefined || !result.response.ok) throw ApiError.from(result.error, result.response);
  return result.data as T;
}

/**
 * POST a multipart form (photo uploads) with the session token, outside
 * openapi-fetch: the browser or React Native must set the multipart
 * boundary itself, so no Content-Type header is set here. Throws ApiError
 * like `call()`.
 */
export async function postForm<T>(path: string, form: FormData): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (currentToken) headers.Authorization = `Bearer ${currentToken}`;
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { method: 'POST', headers, body: form });
  } catch (err) {
    throw ApiError.network(err);
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }
  if (!response.ok) {
    if (response.status === 401 && headers.Authorization) onUnauthorized?.();
    throw ApiError.from(body, response);
  }
  return body as T;
}
