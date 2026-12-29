import Constants from 'expo-constants';
import createClient from 'openapi-fetch';
import type { paths } from '@mestni/api-contract';
import { authHeaders, authMiddleware, reportUnauthorized } from './apiSession';
import { resolveApiUrl } from './apiUrl';
import { ApiError } from './errors';
import { withTimeout } from './timeout';

export const API_URL = resolveApiUrl(process.env.EXPO_PUBLIC_API_URL, Constants.expoConfig?.hostUri, __DEV__);

/** The typed client. Use it through `call()` so failures become ApiError. */
export const api = createClient<paths>({ baseUrl: API_URL });

api.use(authMiddleware);

/** An answer that takes longer than this won't come: a phone's network can hang without ever failing. */
const REQUEST_TIMEOUT_MS = 30_000;
/** A photo of 1 or 2 MB on a slow mobile network. */
const UPLOAD_TIMEOUT_MS = 120_000;

type Result<T> = { data?: T; error?: unknown; response: Response };

/**
 * Await an openapi-fetch call and return its data, or throw an ApiError
 * with the server's error code (or `network_error` / `timeout` when there was no answer).
 *
 *     const venue = await call(api.GET('/v1/venues/{venueId}', { params: { path: { venueId } } }));
 */
export async function call<T>(request: Promise<Result<T>>): Promise<T> {
  let result: Result<T>;
  try {
    result = await withTimeout(request, REQUEST_TIMEOUT_MS);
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
  const headers: Record<string, string> = { Accept: 'application/json', ...authHeaders() };
  const abort = new AbortController();
  const send = async () => {
    const response = await fetch(`${API_URL}${path}`, { method: 'POST', headers, body: form, signal: abort.signal });
    // An error page instead of JSON still has its status.
    const body: unknown = await response.json().catch(() => undefined);
    return { response, body };
  };
  let result: Awaited<ReturnType<typeof send>>;
  try {
    result = await withTimeout(send(), UPLOAD_TIMEOUT_MS, () => abort.abort());
  } catch (err) {
    throw ApiError.network(err);
  }
  const { response, body } = result;
  if (!response.ok) {
    if (response.status === 401) reportUnauthorized(headers.Authorization);
    throw ApiError.from(body, response);
  }
  return body as T;
}
