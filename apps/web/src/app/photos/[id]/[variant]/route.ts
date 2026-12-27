import { API_TIMEOUT_MS, visitorHeaders } from '~/lib/api';
import { apiUrl } from '~/lib/env';
import { isUuid } from '~/lib/routes';

/** A photo from the API, at this site's own address. The file behind an address never changes. */
export async function GET(_req: Request, { params }: RouteContext<'/photos/[id]/[variant]'>) {
  const { id, variant } = await params;
  if (!isUuid(id) || (variant !== 'large' && variant !== 'thumb')) return new Response(null, { status: 404 });
  const res = await fetch(`${apiUrl()}/v1/photos/${id}/${variant}`, {
    headers: await visitorHeaders(),
    cache: 'no-store',
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  }).catch(() => null);
  if (!res?.ok || !res.body) return new Response(null, { status: res?.status === 404 ? 404 : 502 });
  const headers = new Headers({ 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff' });
  for (const name of ['cache-control', 'content-length', 'etag', 'last-modified']) {
    const v = res.headers.get(name);
    if (v) headers.set(name, v);
  }
  return new Response(res.body, { headers });
}
