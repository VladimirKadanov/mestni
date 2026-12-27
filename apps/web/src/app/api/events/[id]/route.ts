import type { NextRequest } from 'next/server';
import { viewerCall } from '~/lib/api';
import { isVenueEvent } from '~/lib/events';
import { fromThisSite } from '~/lib/origin';
import { isUuid } from '~/lib/routes';

/** Search engines run scripts too; they are not visitors. */
const BOT = /bot|crawl|spider|slurp|preview|lighthouse/i;

/** Counts a view or a tap for the owner's statistics. The API leaves out the owners' own. */
export async function POST(req: NextRequest, { params }: RouteContext<'/api/events/[id]'>) {
  const { id } = await params;
  const type = req.nextUrl.searchParams.get('type') ?? '';
  if (!isUuid(id) || !isVenueEvent(type) || !fromThisSite(req)) return new Response(null, { status: 400 });
  if (!BOT.test(req.headers.get('user-agent') ?? '')) {
    // Only a count: when it fails, nobody has to know.
    await viewerCall((api) => api.POST('/v1/venues/{venueId}/events', { params: { path: { venueId: id } }, body: { type } })).catch(() => {});
  }
  return new Response(null, { status: 204 });
}
