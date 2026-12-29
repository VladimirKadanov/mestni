/**
 * The session token on API requests, and noticing when it stopped working.
 * Plain TypeScript (no React Native) so it is unit-tested in Node.
 */
import type { Middleware } from 'openapi-fetch';

let currentToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export const bearer = (token: string) => `Bearer ${token}`;

/** The auth provider keeps this in sync with the stored session. */
export function setApiToken(token: string | null): void {
  currentToken = token;
}

/**
 * The session's Authorization header, for requests made outside the client,
 * e.g. an image source that needs it (claim proofs, admins only).
 */
export function authHeaders(): Record<string, string> {
  return currentToken ? { Authorization: bearer(currentToken) } : {};
}

/** Called when a request of the current session gets 401: the session is gone, sign out locally. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

/**
 * A 401 came back for a request sent with this Authorization header. A late
 * answer to an earlier session says nothing about the current one.
 */
export function reportUnauthorized(sent: string | null | undefined): void {
  if (currentToken && sent === bearer(currentToken)) onUnauthorized?.();
}

export const authMiddleware: Middleware = {
  onRequest({ request }) {
    // Signing out sends the token it is ending itself.
    if (currentToken && !request.headers.has('Authorization')) {
      request.headers.set('Authorization', bearer(currentToken));
    }
    request.headers.set('Accept', 'application/json');
    return request;
  },
  // Must not return the response: on phones `fetch` is Expo's and its response
  // is not an `instanceof Response`, which openapi-fetch refuses by throwing.
  onResponse({ request, response }) {
    if (response.status === 401) reportUnauthorized(request.headers.get('Authorization'));
  },
};
