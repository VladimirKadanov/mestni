import { api } from './api';

type VenueEvent = 'view' | 'call' | 'website' | 'menu' | 'highlight_view' | 'highlight_open';

/** Opening a page again within this time is the same visit. */
const SAME_VISIT_MS = 30 * 60_000;
const lastSent = new Map<string, number>();

/**
 * Counts an opening or a tap for the venue's statistics. The server keeps only
 * a number per venue and day, and leaves out the owner's own. Never waited
 * for, and a failure is nobody's problem.
 */
export function trackVenue(venueId: string, type: VenueEvent): void {
  const now = Date.now();
  if (type === 'view' || type === 'highlight_view') {
    const key = `${type}:${venueId}`;
    if (now - (lastSent.get(key) ?? 0) < SAME_VISIT_MS) return;
    lastSent.set(key, now);
  }
  void api.POST('/v1/venues/{venueId}/events', { params: { path: { venueId } }, body: { type } }).catch(() => undefined);
}
