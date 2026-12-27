import type { Metadata } from 'next';
import { fill } from '@/i18n/translate';
import { venueName } from '@/lib/format';
import { Link } from '~/components/Link';
import { pageOr, publicCall } from '~/lib/api';
import { getVenue } from '~/lib/data';
import { getI18n } from '~/lib/i18n';
import { pageMeta } from '~/lib/meta';
import { photoSrc } from '~/lib/photos';
import { one, withQuery } from '~/lib/routes';

type Props = PageProps<'/[locale]/venue/[id]/photos'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const i18n = await getI18n(params);
  const v = await getVenue((await params).id);
  return pageMeta(i18n, `/venue/${v.id}/photos`, `${i18n.t.photos.title}: ${venueName(v, i18n.locale)}`);
}

export default async function Photos({ params, searchParams }: Props) {
  const { t, w, to, locale } = await getI18n(params);
  const v = await getVenue((await params).id);
  const cursor = one((await searchParams).cursor);
  const page = await pageOr(
    cursor,
    to(`/venue/${v.id}/photos`),
    publicCall((api) =>
      api.GET('/v1/venues/{venueId}/photos', { params: { path: { venueId: v.id }, query: { limit: 48, ...(cursor ? { cursor } : {}) } } }),
    ),
  );
  const name = venueName(v, locale);
  return (
    <div className="wrap stack">
      <p className="crumbs">
        <Link href={to(`/venue/${v.id}`)}>{name}</Link>
      </p>
      <h1>{t.photos.title}</h1>
      {page.items.length ? (
        <div className="photos many">
          {page.items.map((p) => (
            <a key={p.id} href={photoSrc(p.urls.large)}>
              <img
                src={photoSrc(p.urls.thumb)}
                alt={fill(w.venue.photoAlt, { venue: name, name: p.author.displayName ?? t.review.anonymous })}
                loading="lazy"
              />
            </a>
          ))}
        </div>
      ) : (
        <p>{t.photos.gridEmpty}</p>
      )}
      {page.nextCursor ? (
        <p>
          <Link className="btn second" href={to(withQuery(`/venue/${v.id}/photos`, { cursor: page.nextCursor }))}>
            {w.venue.morePhotos}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
