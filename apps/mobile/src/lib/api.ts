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
