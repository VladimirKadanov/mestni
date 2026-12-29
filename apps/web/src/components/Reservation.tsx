import type { ReactNode } from 'react';
import { fill, plural } from '@/i18n/translate';
import { reservationTone, reservationWhen } from '@/lib/revenue';
import type { VenueReservation } from '@/lib/types';
import type { I18n } from '~/lib/i18n';

export function Reservation({ reservation: r, title, details, i18n, children }: { reservation: VenueReservation; title: ReactNode; details?: ReactNode; i18n: I18n; children?: ReactNode }) {
  const { t, locale } = i18n;
  return (
    <article className="card stack-sm">
      <div className="row between">
        <h2 className="who">{title}</h2>
        <span className={reservationTone(r.status) === 'trust' ? 'badge' : 'badge warm'}>{t.reservations.status[r.status]}</span>
      </div>
      <p>
        <b>{reservationWhen(r, t)}</b> · {plural(t.reserve.people, r.partySize, locale)}
      </p>
      {details}
      {r.note ? <p className="lines quiet">{r.note}</p> : null}
      {r.venueNote ? <p className="lines">{fill(t.reservations.venueSays, { note: r.venueNote })}</p> : null}
      {children}
    </article>
  );
}

/** Upcoming or past, as two links. */
export function scopeOf(v: string | undefined): 'upcoming' | 'past' {
  return v === 'past' ? 'past' : 'upcoming';
}
