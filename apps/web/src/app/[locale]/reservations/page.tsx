import { phoneHref, venueName } from '@/lib/format';
import { isOpenReservation } from '@/lib/revenue';
import { cancelReservation } from '~/actions/reservations';
import { AccountShell } from '~/components/AccountShell';
import { ActionForm } from '~/components/ActionForm';
import { Link } from '~/components/Link';
import { Reservation, scopeOf } from '~/components/Reservation';
import { Stitch } from '~/components/Stitch';
import { authedCall, requireMe } from '~/lib/api';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';
import { one } from '~/lib/routes';

type Props = PageProps<'/[locale]/reservations'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.reservations.mine);

export default async function MyReservations({ params, searchParams }: Props) {
  const i18n = await getI18n(params);
  const { t, w, to, locale } = i18n;
  const me = await requireMe(locale, '/reservations');
  const query = await searchParams;
  const scope = scopeOf(one(query.scope));
  const { items } = await authedCall((api) => api.GET('/v1/me/reservations', { params: { query: { scope } } }));
  return (
    <AccountShell me={me} current="reservations" i18n={i18n}>
      <h1>{t.reservations.mine}</h1>
      {items.some((r) => r.id === one(query.sent) && r.status === 'pending') ? (
        <p className="msg good" role="status">
          {t.reserve.sentTitle}. {w.reserve.sent}
        </p>
      ) : null}
      <nav className="chips">
        <Link className="chip" href={to('/reservations')} aria-current={scope === 'upcoming' ? 'true' : undefined}>
          {t.reservations.upcoming}
        </Link>
        <Link className="chip" href={to('/reservations?scope=past')} aria-current={scope === 'past' ? 'true' : undefined}>
          {t.reservations.past}
        </Link>
      </nav>
      {items.length ? null : (
        <div className="empty">
          <Stitch seed="table" />
          <p>{scope === 'past' ? t.reservations.emptyPast : t.reservations.emptyUpcoming}</p>
        </div>
      )}
      {items.map((r) => (
        <Reservation
          key={r.id}
          reservation={r}
          i18n={i18n}
          title={<Link href={to(`/venue/${r.venue.id}`)}>{venueName(r.venue, locale)}</Link>}
          details={r.venue.address ? <p className="quiet">{r.venue.address}</p> : null}
        >
          {isOpenReservation(r) ? (
            <div className="row">
              {r.venue.phone ? <a href={phoneHref(r.venue.phone)}>{r.venue.phone}</a> : null}
              <ActionForm
                action={cancelReservation.bind(null, locale, r.id)}
                submit={t.reservations.cancel}
                tone="link"
                confirm={`${t.reservations.cancelTitle}\n\n${t.reservations.cancelBody}`}
              />
            </div>
          ) : null}
        </Reservation>
      ))}
    </AccountShell>
  );
}
