import type { ReactNode } from 'react';
import { reviewCountLabel, venueAltName, venueMeta, venueName } from '@/lib/format';
import type { VenueSummary } from '@/lib/types';
import type { I18n } from '~/lib/i18n';
import { photoSrc } from '~/lib/photos';
import { Link } from './Link';
import { Score } from './Score';

export function VenueCard({ venue: v, i18n, extra }: { venue: VenueSummary; i18n: I18n; extra?: ReactNode }) {
  const { t, locale, to } = i18n;
  const alt = venueAltName(v, locale);
  const meta = venueMeta(v, locale);
  return (
    <article className={v.coverPhoto ? 'venue' : 'venue bare'}>
      {v.coverPhoto ? (
        // Already sized by the API (480 px); the name is right beside it.
        <img className="thumb" src={photoSrc(v.coverPhoto.urls.thumb)} alt="" loading="lazy" width={96} height={96} />
      ) : null}
      <div className="body">
        <h3>
          <Link href={to(`/venue/${v.id}`)}>{venueName(v, locale)}</Link>
        </h3>
        {alt ? <p>{alt}</p> : null}
        {meta ? <p>{meta}</p> : null}
        {/* Chains have many places of one name: the street tells them apart. */}
        {v.address && meta !== v.address ? <p>{v.address}</p> : null}
        <p>{v.score.reviewCount ? reviewCountLabel(v.score.reviewCount, t, locale) : t.venue.noScore}</p>
        {extra ? <div className="on-top">{extra}</div> : null}
      </div>
      <Score score={v.score} i18n={i18n} />
    </article>
  );
}

export function VenueGrid({ venues, i18n }: { venues: readonly VenueSummary[]; i18n: I18n }) {
  return (
    <ul className="venues">
      {venues.map((v) => (
        <li key={v.id}>
          <VenueCard venue={v} i18n={i18n} />
        </li>
      ))}
    </ul>
  );
}
