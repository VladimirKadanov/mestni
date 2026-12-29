import { NextResponse, type NextRequest } from 'next/server';
import { splitLocale } from './lib/routes';

/**
 * Runs before every page: maps the public address to app/[locale] (Bulgarian
 * has no prefix, English is /en) and sets the content security policy with a
 * fresh nonce.
 */
const TILES = 'https://tiles.openfreemap.org';

function policy(nonce: string): string {
  const dev = process.env.NODE_ENV !== 'production';
  return [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob: ${TILES}`,
    `font-src 'self'`,
    `connect-src 'self' ${TILES}`,
    `worker-src 'self' blob:`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `frame-ancestors 'none'`,
    // Stripe's own pages: a form that starts a payment ends in a redirect there.
    `form-action 'self' https://checkout.stripe.com https://billing.stripe.com`,
  ].join('; ');
}

export function proxy(req: NextRequest) {
  const url = req.nextUrl.clone();
  if (/^\/bg(\/|$)/.test(url.pathname)) {
    // The internal form of a Bulgarian address: one address per page.
    url.pathname = splitLocale(url.pathname).path;
    return NextResponse.redirect(url, 308);
  }

  const nonce = btoa(crypto.randomUUID());
  const csp = policy(nonce);
  const headers = new Headers(req.headers);
  headers.set('x-nonce', nonce);
  headers.set('content-security-policy', csp);

  const { locale, path } = splitLocale(url.pathname);
  headers.set('x-locale', locale);
  url.pathname = path === '/' ? `/${locale}` : `/${locale}${path}`;
  const res = NextResponse.rewrite(url, { request: { headers } });
  res.headers.set('content-security-policy', csp);
  return res;
}

export const config = {
  // Pages only: not files, photos or the JSON endpoints.
  matcher: ['/((?!_next/|api/|photos/|health$|icon|apple-icon|robots\\.txt|sitemap\\.xml|.*\\.(?:png|svg|ico|txt|xml|webmanifest)$).*)'],
};
