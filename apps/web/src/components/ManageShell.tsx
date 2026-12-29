import { CalendarDays, ChartColumn, CreditCard, Images, PencilLine, Tag, ToggleRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { venueName } from '@/lib/format';
import type { VenueSummary } from '@/lib/types';
import { getMe } from '~/lib/api';
import type { I18n } from '~/lib/i18n';
import { manageHref, type ManagePage } from '~/lib/manage';
import { Link } from './Link';
import { Shell } from './Shell';

const PAGES = { '': ChartColumn, '/reservations': CalendarDays, '/offers': Tag, '/photos': Images, '/edit': PencilLine, '/plan': CreditCard };

/** The pages where an owner (or an administrator) runs a venue. */
export async function ManageShell({
  venue,
  current,
  title,
  i18n,
  pending,
  hidden = false,
  children,
}: {
  venue: Pick<VenueSummary, 'id' | 'name' | 'nameLatin'>;
  current: ManagePage | '/edit';
  title: string;
  i18n: I18n;
  /** Reservations waiting for an answer. */
  pending?: number;
  /** Taken out of the guide: only the plan can still be reached. */
  hidden?: boolean;
  children: ReactNode;
}) {
  const { t, w, to, locale } = i18n;
  const me = await getMe();
  const name = venueName(venue, locale);
  const labels = { '': t.manage.stats, '/reservations': t.manage.reservations, '/offers': t.manage.offers, '/photos': t.photos.title, '/edit': t.owner.editDetails, '/plan': w.plan.link };
  const pages = (Object.keys(PAGES) as (keyof typeof PAGES)[]).filter((p) => !hidden || p === '/plan');
  return (
    <Shell
      title={hidden ? name : <Link href={to(`/venue/${venue.id}`)}>{name}</Link>}
      label={t.manage.title}
      items={[
        ...pages.map((p) => ({
          href: to(p === '/edit' ? `/venue/${venue.id}/edit` : manageHref(venue.id, p)),
          label: labels[p],
          icon: PAGES[p],
          current: p === current,
          count: p === '/reservations' ? pending : undefined,
        })),
        // Switching plans on and off is the administrator's side of the same venue.
        ...(me?.role === 'admin' && !hidden ? [{ href: to(`/admin/plans/${venue.id}`), label: t.adminPlans.plans, icon: ToggleRight, current: false }] : []),
      ]}
    >
      <h1>{title}</h1>
      {children}
    </Shell>
  );
}

/** Instead of a paid tool when there is no plan. */
export function NeedsPlan({ venueId, i18n }: { venueId: string; i18n: I18n }) {
  const { w, to } = i18n;
  return (
    <div className="needs">
      <p>{w.manage.needsPlan}</p>
      <Link className="btn" href={to(manageHref(venueId, '/plan'))}>
        {w.manage.seePlan}
      </Link>
    </div>
  );
}
