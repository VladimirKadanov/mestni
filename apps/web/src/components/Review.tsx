import { BadgeCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { fill, plural } from '@/i18n/translate';
import { relativeDate } from '@/lib/format';
import type { Review as ReviewData } from '@/lib/types';
import type { I18n } from '~/lib/i18n';
import { photoSrc, viewerWords } from '~/lib/photos';
import { Avatar } from './Avatar';
import { Photos } from './Photos';
import { Bars } from './Score';

/** One review, with the venue's answer under it. `title` replaces the author (in "my reviews"). */
export function Review({
  review: r,
  i18n,
  title,
  venueName,
  children,
}: {
  review: ReviewData;
  i18n: I18n;
  title?: ReactNode;
  venueName: string;
  children?: ReactNode;
}) {
  const { t, w, locale } = i18n;
  const author = r.author.displayName ?? t.review.anonymous;
  return (
    <>
      <div className="row between">
        <div className="by">
          {title ? null : <Avatar name={author} />}
          <div>
            <h3>{title ?? author}</h3>
            <p className="small quiet">
              {title ? null : `${plural(t.review.authorReviews, r.author.reviewCount, locale)} · `}
              {relativeDate(r.createdAt, t, locale)}
            </p>
          </div>
        </div>
        <Bars rating={r.rating} i18n={i18n} />
      </div>
      {r.isVerifiedVisit ? (
        <p>
          <span className="badge">
            <BadgeCheck size={16} aria-hidden /> {t.review.verified}
          </span>
        </p>
      ) : null}
      {r.body ? <p className="text">{r.body}</p> : null}
      {r.photos.length ? (
        <Photos
          className="strip"
          words={viewerWords(t)}
          photos={r.photos.map((p) => ({
            id: p.id,
            thumb: photoSrc(p.urls.thumb),
            large: photoSrc(p.urls.large),
            alt: fill(w.venue.photoAlt, { venue: venueName, name: author }),
            caption: fill(t.photos.by, { name: author }),
          }))}
        />
      ) : null}
      {r.ownerReply ? (
        <div className="reply">
          <h4 className="small">
            {t.ownerReply.title} <span className="quiet">{relativeDate(r.ownerReply.updatedAt, t, locale)}</span>
          </h4>
          <p>{r.ownerReply.body}</p>
        </div>
      ) : null}
      {children}
    </>
  );
}
