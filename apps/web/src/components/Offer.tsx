import type { ReactNode } from 'react';
import { offerDates } from '@/lib/revenue';
import type { Offer as OfferData } from '@/lib/types';
import type { I18n } from '~/lib/i18n';

/** An offer is always labeled as advertising, wherever it shows. */
export function Offer({ offer: o, i18n, venue }: { offer: OfferData; i18n: I18n; venue?: ReactNode }) {
  const { t } = i18n;
  return (
    <article className="offer">
      <p className="row small">
        <span className="badge warm">{t.ads.label}</span>
        <span className="quiet">{offerDates(o, t)}</span>
      </p>
      <h3>{o.title}</h3>
      {o.body ? <p className="lines">{o.body}</p> : null}
      {venue ? <p>{venue}</p> : null}
    </article>
  );
}
