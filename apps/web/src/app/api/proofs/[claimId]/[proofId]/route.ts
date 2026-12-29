import { API_TIMEOUT_MS, sessionToken, visitorHeaders } from '~/lib/api';
import { apiUrl } from '~/lib/env';
import { isUuid } from '~/lib/routes';

/** A proof image of an ownership claim. The API gives it to administrators only; never kept by a browser. */
export async function GET(_req: Request, { params }: RouteContext<'/api/proofs/[claimId]/[proofId]'>) {
  const { claimId, proofId } = await params;
  const token = await sessionToken();
  if (!isUuid(claimId) || !isUuid(proofId) || !token) return new Response(null, { status: 404 });
  const res = await fetch(`${apiUrl()}/v1/admin/claims/${claimId}/proofs/${proofId}`, {
    headers: { ...(await visitorHeaders()), authorization: `Bearer ${token}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  }).catch(() => null);
  if (!res?.ok || !res.body) return new Response(null, { status: !res || res.status >= 500 ? 502 : 404 });
  return new Response(res.body, {
    headers: { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' },
  });
}
