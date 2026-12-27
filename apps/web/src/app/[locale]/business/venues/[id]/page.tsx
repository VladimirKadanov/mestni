import { fill, plural } from '@/i18n/translate';
import { formatInteger, shortDay } from '@/lib/format';
import { STATS_PERIODS, statRows } from '@/lib/revenue';
import type { VenueStats } from '@/lib/types';
import { Link } from '~/components/Link';
import { ManageHead } from '~/components/ManageHead';
import { authedCall } from '~/lib/api';
import { getI18n, type I18n } from '~/lib/i18n';
import { loadManaged, manageHref } from '~/lib/manage';
import { privateMeta } from '~/lib/meta';
import { one, withQuery } from '~/lib/routes';

type Props = PageProps<'/[locale]/business/venues/[id]'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.manage.stats);

export default async function Statistics({ params, searchParams }: Props) {
  const i18n = await getI18n(params);
  const { t, to, locale } = i18n;
  const { venue, manage } = await loadManaged(i18n, (await params).id, '');
  const asked = Number(one((await searchParams).days));
  const days = STATS_PERIODS.find((d) => d === asked) ?? 30;
  const stats = await authedCall((api) => api.GET('/v1/venues/{venueId}/stats', { params: { path: { venueId: venue.id }, query: { days } } }));
  return (
    <div className="wrap reading stack-lg">
      <ManageHead venue={venue} current="" title={t.manage.stats} i18n={i18n} />
      {manage.pendingReservations ? (
        <p className="msg">
          <Link href={to(manageHref(venue.id, '/reservations'))}>{plural(t.manage.pending, manage.pendingReservations, locale)}</Link>
        </p>
      ) : null}
      <nav className="chips" aria-label={t.stats.period}>
        {STATS_PERIODS.map((d) => (
          <Link key={d} className="chip" href={to(withQuery(manageHref(venue.id), { days: d }))} aria-current={d === days ? 'true' : undefined}>
            {fill(t.stats.lastDays, { days: d })}
          </Link>
        ))}
      </nav>
      <Daily daily={stats.daily} i18n={i18n} />
      <dl className="card stats">
        {statRows(stats.totals, stats.previousTotals).map((key) => (
          <div key={key}>
            <dt>{t.stats[key]}</dt>
            <dd>
              <b>{formatInteger(stats.totals[key], locale)}</b>
              <span className="small quiet">{fill(t.stats.before, { count: formatInteger(stats.previousTotals[key], locale) })}</span>
            </dd>
          </div>
        ))}
      </dl>
      <p>{plural(t.stats.savedBy, stats.savedByTotal, locale)}</p>
      <p className="small quiet">{t.stats.note}</p>
    </div>
  );
}

/** One bar per day; the numbers that matter are in words beside it. */
function Daily({ daily, i18n }: { daily: VenueStats['daily']; i18n: I18n }) {
  const { t, locale } = i18n;
  const top = daily.reduce((a, b) => (b.views > a.views ? b : a), { day: '', views: 0 });
  if (!top.views) return null;
  const summary = fill(t.stats.chartSummary, { max: formatInteger(top.views, locale), day: shortDay(top.day, t) });
  return (
    <figure className="card stack-sm">
      <figcaption className="row between">
        <b>{t.stats.chart}</b>
        <span className="small quiet">{summary}</span>
      </figcaption>
      <div className="daily" role="img" aria-label={`${t.stats.chart}. ${summary}`}>
        {daily.map((d) => (
          <i key={d.day} title={`${shortDay(d.day, t)}: ${formatInteger(d.views, locale)}`}>
            <i style={{ height: `${(d.views / top.views) * 100}%` }} />
          </i>
        ))}
      </div>
      <p className="row between small quiet" aria-hidden="true">
        <span>{shortDay(daily[0]!.day, t)}</span>
        <span>{shortDay(daily[daily.length - 1]!.day, t)}</span>
      </p>
    </figure>
  );
}
