import 'server-only';
import { notFound, redirect } from 'next/navigation';
import { authedCall, requireMe } from './api';
import { getVenue } from './data';
import type { I18n } from './i18n';
import { isUuid } from './routes';

export type ManagePage = '' | '/offers' | '/reservations' | '/photos' | '/plan';
export const manageHref = (venueId: string, page: ManagePage = '') => `/business/venues/${venueId}${page}`;

/** For the pages where an owner (or an administrator) runs a venue. */
export async function loadManaged(i18n: I18n, id: string, page: ManagePage) {
  const me = await requireMe(i18n.locale, manageHref(id, page));
  if (!isUuid(id)) notFound();
  const venue = await getVenue(id);
  if (!venue.viewer.isOwner && me.role !== 'admin') redirect(i18n.to(`/venue/${id}`));
  const manage = await authedCall((api) => api.GET('/v1/venues/{venueId}/manage', { params: { path: { venueId: id } } }));
  return { venue, manage, isOwner: venue.viewer.isOwner, isAdmin: me.role === 'admin' };
}
