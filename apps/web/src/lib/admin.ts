import 'server-only';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ApiError } from '@/lib/errors';
import { authedCall, requireMe } from './api';
import type { I18n } from './i18n';

/** Administrators only; for everyone else these pages don't exist. */
export async function requireAdmin(i18n: I18n, path: string) {
  const me = await requireMe(i18n.locale, path);
  if (me.role !== 'admin') notFound();
  return me;
}

/** The role was taken away while the page was open: the same answer as `requireAdmin`. */
export async function adminCall<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) notFound();
    throw err;
  }
}

/** What waits for a decision. Asked at most once per page. */
export const getQueues = cache(async () => {
  const [reports, claims, requests] = await adminCall(
    Promise.all([
      authedCall((api) => api.GET('/v1/admin/reports')),
      authedCall((api) => api.GET('/v1/admin/claims', { params: { query: { status: 'pending' } } })),
      authedCall((api) => api.GET('/v1/admin/invoice-requests')),
    ]),
  );
  return { reports: reports.items, claims: claims.items, requests: requests.items };
});
