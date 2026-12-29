/**
 * Addresses. Bulgarian lives at the root, English under /en. Inside the app
 * every route is under app/[locale]; proxy.ts maps the public address to it.
 */
import type { Locale } from '@/i18n/strings';

export const DEFAULT_LOCALE: Locale = 'bg';

/** The public address of a page: `href('en', '/search')` is `/en/search`. */
export function href(locale: Locale, path: string): string {
  if (locale === DEFAULT_LOCALE) return path;
  return path === '/' ? `/${locale}` : `/${locale}${path}`;
}

/** Split a pathname into its language and the path without it. `/bg/…` is the internal form of Bulgarian. */
export function splitLocale(pathname: string): { locale: Locale; path: string } {
  const m = /^\/(bg|en)(?=\/|$)/.exec(pathname);
  if (!m) return { locale: DEFAULT_LOCALE, path: pathname || '/' };
  return { locale: m[1] as Locale, path: pathname.slice(m[0].length) || '/' };
}

/**
 * Where to go after signing in. `next` comes from the address bar, so only
 * paths on this site are accepted: anything a browser could read as another
 * site ("//evil", "/\evil", or a tab or newline hiding one) becomes "/".
 */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith('/') || /[\\\u0000-\u001f\u007f]/.test(next)) return '/';
  try {
    const url = new URL(next, 'http://site.invalid');
    if (url.origin !== 'http://site.invalid') return '/';
    const path = url.pathname + url.search + url.hash;
    return path.startsWith('//') ? '/' : path;
  } catch {
    return '/';
  }
}

export type Query = Record<string, string | number | null | undefined>;

/** Add the set values to a path as a query string. */
export function withQuery(path: string, query: Query): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v != null && v !== '') q.set(k, String(v));
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

/** One value of a search parameter (`?q=a&q=b` gives the first). */
export function one(v: string | string[] | undefined): string | undefined {
  const s = Array.isArray(v) ? v[0] : v;
  // Control characters can't be typed, only put in an address; the database refuses some.
  return s?.replace(/\p{Cc}/gu, ' ').trim() || undefined;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string): boolean => UUID.test(v);
