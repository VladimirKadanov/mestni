import type { NextRequest } from 'next/server';
import { sessionToken, visitorHeaders } from '~/lib/api';
import { apiUrl } from '~/lib/env';
import { fromThisSite } from '~/lib/origin';
import { isUuid } from '~/lib/routes';

const TARGETS = {
  review: (id: string) => `/v1/reviews/${id}/photos`,
  claim: (id: string) => `/v1/me/claims/${id}/proofs`,
  venue: (id: string) => `/v1/venues/${id}/owner-photos`,
} as const;

const refuse = (status: number, code: string) => Response.json({ error: { code, message: code } }, { status });

/**
 * One photo for a review or a venue, or one proof image for a claim, passed straight to
 * the API with the person's session. The API checks size, type and rights.
 */
export async function POST(req: NextRequest, { params }: RouteContext<'/api/uploads/[kind]/[id]'>) {
  const { kind, id } = await params;
  if (!(kind === 'review' || kind === 'claim' || kind === 'venue') || !isUuid(id)) return refuse(404, 'not_found');
  if (!fromThisSite(req)) return refuse(403, 'forbidden');
  const token = await sessionToken();
  if (!token) return refuse(401, 'unauthorized');
  const type = req.headers.get('content-type') ?? '';
  if (!type.startsWith('multipart/form-data') || !req.body) return refuse(400, 'validation_error');

  const res = await fetch(apiUrl() + TARGETS[kind](id), {
    method: 'POST',
    headers: { ...(await visitorHeaders()), authorization: `Bearer ${token}`, 'content-type': type },
    body: req.body,
    duplex: 'half',
    // Slow phones need long, but not for ever.
    signal: AbortSignal.timeout(180_000),
  } as RequestInit).catch(() => null);
  if (!res) return refuse(502, 'network_error');
  return new Response(res.body, { status: res.status, headers: { 'content-type': 'application/json' } });
}
