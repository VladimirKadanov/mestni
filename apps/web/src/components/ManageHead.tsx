import { venueName } from '@/lib/format';
import type { VenueSummary } from '@/lib/types';
import type { I18n } from '~/lib/i18n';
import { manageHref, type ManagePage } from '~/lib/manage';
import { Link } from './Link';

/** The venue's name and the way between the pages that run it. */
export function ManageHead({ venue, current, title, i18n, hidden = false }: { venue: Pick<VenueSummary, 'id' | 'name' | 'nameLatin'>; current: ManagePage; title: string; i18n: I18n; /** Taken out of the guide: only the plan can still be reached. */ hidden?: boolean }) {
  const { t, w, to, locale } = i18n;
  const pages: [ManagePage, string][] = [
    ['', t.manage.stats],
    ['/reservations', t.manage.reservations],
    ['/offers', t.manage.offers],
    ['/photos', t.photos.title],
    ['/plan', w.plan.link],
  ];
  return (
    <header className="stack">
      <p className="crumbs">
        <Link href={to('/business')}>{w.business.title}</Link>
        {' / '}
        {hidden ? venueName(venue, locale) : <Link href={to(`/venue/${venue.id}`)}>{venueName(venue, locale)}</Link>}
      </p>
      <h1>{title}</h1>
      {hidden ? null : (
        <nav className="chips" aria-label={t.manage.title}>
          {pages.map(([page, label]) => (
            <Link key={page} className="chip" href={to(manageHref(venue.id, page))} aria-current={page === current ? 'page' : undefined}>
              {label}
            </Link>
          ))}
          <Link className="chip" href={to(`/venue/${venue.id}/edit`)}>
            {t.owner.editDetails}
          </Link>
        </nav>
      )}
    </header>
  );
}

/** Instead of a paid tool when there is no plan. */
export function NeedsPlan({ venueId, i18n }: { venueId: string; i18n: I18n }) {
  const { w, to } = i18n;
  return (
    <div className="owner-strip">
      <p>{w.manage.needsPlan}</p>
      <Link className="btn" href={to(manageHref(venueId, '/plan'))}>
        {w.manage.seePlan}
      </Link>
    </div>
  );
}
