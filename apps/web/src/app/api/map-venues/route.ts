import type { NextRequest } from 'next/server';
import { ApiError } from '@/lib/errors';
import { publicCall } from '~/lib/api';

/** Venues inside the visible part of the map, best first (200 at most). */
export async function GET(req: NextRequest) {
  const bbox = req.nextUrl.searchParams.get('bbox') ?? '';
  const cuisine = req.nextUrl.searchParams.get('cuisine');
  try {
    const page = await publicCall((api) =>
      api.GET('/v1/venues', { params: { query: { bbox, sort: 'top', limit: 200, ...(cuisine ? { cuisine } : {}) } } }),
    );
    return Response.json({ items: page.items, more: page.nextCursor !== null });
  } catch (err) {
    const e = err instanceof ApiError ? err : new ApiError(500, 'internal_error', '');
    return Response.json({ error: e.code }, { status: e.status || 502 });
  }
}
