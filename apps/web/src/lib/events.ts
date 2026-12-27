import type { paths } from '@mestni/api-contract';

export type VenueEvent = paths['/v1/venues/{venueId}/events']['post']['requestBody']['content']['application/json']['type'];

const EVENTS: Record<VenueEvent, true> = { view: true, call: true, website: true, menu: true, highlight_view: true, highlight_open: true };
export const isVenueEvent = (v: string): v is VenueEvent => Object.hasOwn(EVENTS, v);

/** From the browser. A beacon still leaves when the tap opens another page. */
export function countEvent(venueId: string, type: VenueEvent): void {
  navigator.sendBeacon?.(`/api/events/${venueId}?type=${type}`);
}
