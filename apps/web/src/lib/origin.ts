import 'server-only';
import type { NextRequest } from 'next/server';
import { siteUrl } from './env';

/** Sent by a page of this site. The cookie is SameSite=Lax already; this also refuses other subdomains. */
export function fromThisSite(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  return origin === new URL(siteUrl()).origin || origin === req.nextUrl.origin;
}
