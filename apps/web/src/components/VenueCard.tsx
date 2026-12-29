import type { ReactNode } from 'react';
import { reviewCountLabel, venueAltName, venueMeta, venueName } from '@/lib/format';
import type { VenueSummary } from '@/lib/types';
import type { I18n } from '~/lib/i18n';
import { photoSrc } from '~/lib/photos';
import { Link } from './Link';
import { OpenStatus } from './OpenStatus';
import { Score } from './Score';
import { Stitch } from './Stitch';

/** The heading level that follows the one above the list. */
type Heading = 'h2' | 'h3';

/** The venue's photo, or its own embroidery while it has none. */
function Cover({ venue: v, large = false }: { venue: VenueSummary; large?: boolean }) {
  return v.coverPhoto ? (
    // Already sized by the API (480 and 1600 px); the name is right beside it.
    <img className="cover" src={photoSrc(large ? v.coverPhoto.urls.large : v.coverPhoto.urls.thumb)} alt="" loading="lazy" />
  ) : (
    <Stitch seed={v.id} band={large} className="cover" />
  );
}

/** A row: cover, name and details, score. */
export function VenueCard({ venue: v, i18n, extra, rank, heading: H = 'h3' }: { venue: VenueSummary; i18n: I18n; extra?: ReactNode; rank?: ReactNode; heading?: Heading }) {
  const { t, locale, to } = i18n;
  const alt = venueAltName(v, locale);
  const meta = venueMeta(v, locale);
  return (
    <article className={rank ? 'venue has-rank' : 'venue'} data-venue={v.id}>
      {rank}
      <Cover venue={v} />
      <div className="body">
        <H>
          <Link href={to(`/venue/${v.id}`)}>{venueName(v, locale)}</Link>
        </H>
        {alt ? <p className="alt">{alt}</p> : null}
        {meta ? <p>{meta}</p> : null}
        {/* Chains have many places of one name: the street tells them apart. */}
        {v.address && meta !== v.address ? <p>{v.address}</p> : null}
        {v.score.reviewCount ? <p>{reviewCountLabel(v.score.reviewCount, t, locale)}</p> : null}
        {v.openingHours ? (
          <p>
            <OpenStatus hours={v.openingHours} t={t} short />
          </p>
        ) : null}
        {extra ? <div className="on-top">{extra}</div> : null}
      </div>
      <Score score={v.score} i18n={i18n} />
    </article>
  );
}

/** A picture with the score on it, for the places we want to show off. */
export function VenueTile({ venue: v, i18n, rank, heading: H = 'h3' }: { venue: VenueSummary; i18n: I18n; rank?: ReactNode; heading?: Heading }) {
  const { t, locale, to } = i18n;
  return (
    <article className="tile">
      <div className="tile-cover">
        <Cover venue={v} large />
        {rank}
        <Score score={v.score} i18n={i18n} />
      </div>
      <H>
        <Link href={to(`/venue/${v.id}`)}>{venueName(v, locale)}</Link>
      </H>
      <div className="tile-meta">
        <p>{[venueMeta(v, locale), v.score.reviewCount ? reviewCountLabel(v.score.reviewCount, t, locale) : null].filter(Boolean).join(' · ')}</p>
        {v.openingHours ? (
          <p>
            <OpenStatus hours={v.openingHours} t={t} short />
          </p>
        ) : null}
      </div>
    </article>
  );
}

export function VenueGrid({ venues, i18n, heading }: { venues: readonly VenueSummary[]; i18n: I18n; heading?: Heading }) {
  return (
    <ul className="venues">
      {venues.map((v) => (
        <li key={v.id}>
          <VenueCard venue={v} i18n={i18n} heading={heading} />
        </li>
      ))}
    </ul>
  );
}
