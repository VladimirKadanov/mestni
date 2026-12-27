import { redirect } from 'next/navigation';
import { fill } from '@/i18n/translate';
import { shortDay, venueName } from '@/lib/format';
import { bookableDays, timeSlots } from '@/lib/revenue';
import { Link } from '~/components/Link';
import { ReserveForm } from '~/components/ReserveForm';
import { requireMe } from '~/lib/api';
import { getVenue } from '~/lib/data';
import { hoursLines } from '~/lib/hours';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';

type Props = PageProps<'/[locale]/venue/[id]/reserve'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.reserve.title);

export default async function Reserve({ params }: Props) {
  const { t, w, to, locale } = await getI18n(params);
  const v = await getVenue((await params).id);
  const me = await requireMe(locale, `/venue/${v.id}/reserve`);
  if (v.viewer.isOwner) redirect(to(`/venue/${v.id}`));
  const days = v.reservations ? bookableDays(v.reservations) : [];
  return (
    <div className="wrap narrow stack">
      <p className="crumbs">
        <Link href={to(`/venue/${v.id}`)}>{venueName(v, locale)}</Link>
      </p>
      <h1>{t.reserve.title}</h1>
      {v.reservations && days.length ? (
        <>
          <p>{t.reserve.intro}</p>
          {v.openingHours ? <p className="quiet">{fill(t.reserve.hoursNote, { hours: hoursLines(v.openingHours, locale).join('; ') })}</p> : null}
          <ReserveForm
            locale={locale}
            venueId={v.id}
            days={days.map((d) => ({ value: d, label: shortDay(d, t) }))}
            firstDaySlots={timeSlots(days[0]!, v.reservations)}
            slots={timeSlots(days[1] ?? days[0]!, v.reservations)}
            maxPartySize={v.reservations.maxPartySize}
            name={me.displayName ?? ''}
            t={t.reserve}
            busy={w.form.working}
          />
        </>
      ) : (
        <p>{t.reserve.unavailable}</p>
      )}
    </div>
  );
}
