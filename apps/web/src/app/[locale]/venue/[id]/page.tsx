import { ArrowRight, BookOpen, Clock, Globe, MapPin, Phone, type LucideIcon } from 'lucide-react';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { fill, plural } from '@/i18n/translate';
import {
  cityName,
  cuisineName,
  formatInteger,
  phoneHref,
  priceLabel,
  reviewCountLabel,
  venueAltName,
  venueName,
  websiteHref,
  websiteLabel,
} from '@/lib/format';
import { canClaim } from '@/lib/owner';
import type { VenueDetail } from '@/lib/types';
import { canConfirmVisit } from '@/lib/visit';
import { deleteReply, saveReply } from '~/actions/venue';
import { ActionForm } from '~/components/ActionForm';
import { ConfirmVisit } from '~/components/ConfirmVisit';
import { CountTap, CountView } from '~/components/Count';
import { Hours } from '~/components/Hours';
import { Link } from '~/components/Link';
import { Offer } from '~/components/Offer';
import { OpenStatus } from '~/components/OpenStatus';
import { Photos } from '~/components/Photos';
import { PlacesMap } from '~/components/PlacesMap';
import { Review } from '~/components/Review';
import { SaveMenu } from '~/components/SaveMenu';
import { Score } from '~/components/Score';
import { Share } from '~/components/Share';
import { Stitch } from '~/components/Stitch';
import { getMe, pageOr, publicCall, signInHref } from '~/lib/api';
import { findCity, getVenue } from '~/lib/data';
import { siteUrl } from '~/lib/env';
import { getI18n, type I18n } from '~/lib/i18n';
import { venueJsonLd } from '~/lib/jsonld';
import { locateProblems } from '~/lib/locate';
import { pageMeta } from '~/lib/meta';
import { photoSrc, viewerWords } from '~/lib/photos';
import { one, withQuery } from '~/lib/routes';

type Props = PageProps<'/[locale]/venue/[id]'>;

const STRIP = 8;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const i18n = await getI18n(params);
  const v = await getVenue((await params).id);
  const city = await findCity(v.citySlug);
  const names = { name: venueName(v, i18n.locale), city: city ? cityName(city, i18n.locale) : '' };
  return pageMeta(
    i18n,
    `/venue/${v.id}`,
    `${names.name}, ${names.city}`,
    fill(i18n.w.meta.venueDescription, names),
    v.coverPhoto ? photoSrc(v.coverPhoto.urls.large) : undefined,
  );
}

export default async function VenuePage({ params, searchParams }: Props) {
  const i18n = await getI18n(params);
  const { t, w, to, locale } = i18n;
  const v = await getVenue((await params).id);
  const path = `/venue/${v.id}`;
  const cursor = one((await searchParams).cursor);
  const [me, city, reviews, photos, nonce] = await Promise.all([
    getMe(),
    findCity(v.citySlug),
    pageOr(
      cursor,
      to(path),
      publicCall((api) =>
        api.GET('/v1/venues/{venueId}/reviews', { params: { path: { venueId: v.id }, query: { limit: 20, ...(cursor ? { cursor } : {}) } } }),
      ),
    ),
    v.photoCount
      ? publicCall((api) => api.GET('/v1/venues/{venueId}/photos', { params: { path: { venueId: v.id }, query: { limit: STRIP } } }))
      : null,
    headers().then((h) => h.get('x-nonce') ?? undefined),
  ]);
  const name = venueName(v, locale);
  const alt = venueAltName(v, locale);
  const canReview = v.status === 'active' && !v.viewer.isOwner;
  const site = siteUrl();
  const shown = (photos?.items ?? []).map((p) => {
    const by = p.author.displayName ?? t.review.anonymous;
    return {
      id: p.id,
      thumb: photoSrc(p.urls.thumb),
      large: photoSrc(p.urls.large),
      alt: fill(w.venue.photoAlt, { venue: name, name: by }),
      caption: fill(t.photos.by, { name: by }),
    };
  });

  return (
    <div className="wrap stack-lg">
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{ __html: venueJsonLd(v, site + to(path), site, city ? cityName(city, locale) : '') }}
      />
      <header className="stack">
        <CountView venueId={v.id} type="view" />
        {city ? (
          <nav className="crumbs" aria-label={w.venue.breadcrumb}>
            <Link href={to(`/${city.slug}`)}>{cityName(city, locale)}</Link>
            {v.cuisines[0] ? (
              <>
                {' / '}
                <Link href={to(`/${city.slug}/rankings/${v.cuisines[0].slug}`)}>{cuisineName(v.cuisines[0], locale)}</Link>
              </>
            ) : null}
          </nav>
        ) : null}
        {shown.length ? (
          <div className="stack-sm">
            <Photos className={`mosaic few-${shown.length}`} words={viewerWords(t)} photos={shown} />
            {v.photoCount > 1 ? (
              <Link className="more" href={to(`${path}/photos`)}>
                {plural(w.venue.allPhotos, v.photoCount, locale)} <ArrowRight size={18} aria-hidden />
              </Link>
            ) : null}
          </div>
        ) : (
          <Stitch seed={v.id} band className="venue-cover" />
        )}
        <div className="venue-head">
          <div className="stack-sm">
            <h1>{name}</h1>
            {alt ? <p className="quiet">{alt}</p> : null}
            <p className="meta">
              {[
                v.score.reviewCount ? reviewCountLabel(v.score.reviewCount, t, locale) : null,
                ...v.cuisines.map((c) => cuisineName(c, locale)),
                priceLabel(v.priceLevel),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {v.status === 'active' && v.openingHours ? (
              <p>
                <OpenStatus hours={v.openingHours} t={t} />
              </p>
            ) : null}
            {v.status === 'closed' || v.isClaimed ? (
              <p className="row">
                {v.status === 'closed' ? <span className="badge warm">{t.venue.closed}</span> : null}
                {v.isClaimed ? <span className="badge">{t.venue.claimed}</span> : null}
              </p>
            ) : null}
          </div>
          <Score score={v.score} i18n={i18n} large />
        </div>
        {v.score.value == null ? <p className="quiet reading">{t.venue.noScoreExplain}</p> : null}
      </header>

      <div className="two">
        <div className="stack-lg">
          {v.offers.length ? (
            <section className="stack" aria-labelledby="offers">
              <h2 id="offers">{t.offers.venueTitle}</h2>
              <ul className="offers">
                {v.offers.map((o) => (
                  <li key={o.id}>
                    <Offer offer={o} i18n={i18n} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {v.ownerPhotos.length ? (
            <section className="stack" aria-labelledby="owner-photos">
              <h2 id="owner-photos">{t.ownerPhotos.title}</h2>
              <Photos
                words={viewerWords(t)}
                photos={v.ownerPhotos.map((p, i) => ({
                  id: p.id,
                  thumb: photoSrc(p.urls.thumb),
                  large: photoSrc(p.urls.large),
                  alt: `${name}. ${t.ownerPhotos.caption} ${i + 1}`,
                  caption: t.ownerPhotos.caption,
                }))}
              />
            </section>
          ) : null}
          <section className="stack" aria-labelledby="reviews">
            <h2 id="reviews">
              {t.venue.reviewsTitle} {v.score.reviewCount ? <span className="quiet">{formatInteger(v.score.reviewCount, locale)}</span> : null}
            </h2>
            {v.myReview && canConfirmVisit(v.myReview) ? (
              <ConfirmVisit
                locale={locale}
                reviewId={v.myReview.id}
                words={{
                  explain: t.visit.explain,
                  confirm: t.visit.confirm,
                  busy: t.visit.locating,
                  problems: { ...locateProblems(t), timeout: t.visit.timeout },
                }}
              />
            ) : null}
            {reviews.items.length ? (
              <ul className="reviews">
                {reviews.items.map((r) => (
                  <li key={r.id}>
                    <Review review={r} i18n={i18n} venueName={name}>
                      {v.viewer.isOwner ? <ReplyControls venue={v} review={r} i18n={i18n} /> : null}
                      {me?.id === r.author.id ? null : (
                        <p className="small">
                          <Link className="quiet" href={to(`/report/${r.id}`)} rel="nofollow">
                            {t.review.report}
                          </Link>
                        </p>
                      )}
                    </Review>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{t.venue.noReviews}</p>
            )}
            {reviews.nextCursor ? (
              <p>
                <Link className="btn second" href={to(withQuery(path, { cursor: reviews.nextCursor }))}>
                  {t.venue.loadMore}
                </Link>
              </p>
            ) : null}
          </section>
        </div>

        <aside className="stack">
          <div className="stack-sm save-actions">
            {v.reservations && !v.viewer.isOwner ? (
              <Link className="btn" href={to(`${path}/reserve`)}>
                {t.reserve.button}
              </Link>
            ) : null}
            {canReview ? (
              <Link className={v.reservations ? 'btn second' : 'btn'} href={to(`${path}/review`)}>
                {v.myReview ? t.venue.editReview : t.venue.writeReview}
              </Link>
            ) : null}
            {me ? (
              <SaveMenu venue={v} i18n={i18n} />
            ) : (
              <Link className="btn second" href={signInHref(locale, path)}>
                {w.venue.signInToSave}
              </Link>
            )}
            <Share url={site + to(path)} title={name} label={t.browse.share} copied={w.venue.linkCopied} />
          </div>
          {v.viewer.isOwner || me?.role === 'admin' ? (
            <div className="card stack-sm">
              {v.viewer.isOwner ? <p>{t.owner.youOwn}</p> : null}
              <Link className="btn second" href={to(`/business/venues/${v.id}`)}>
                {v.viewer.isOwner ? t.manage.open : t.manage.openAdmin}
              </Link>
              <p className="small quiet">{t.manage.openHint}</p>
              <Link href={to(`${path}/edit`)}>{t.owner.editDetails}</Link>
            </div>
          ) : null}
          <Facts venue={v} i18n={i18n} />
          {canClaim(v) ? (
            <p className="small">
              <Link href={to(`${path}/claim`)}>{t.claim.link}</Link>
            </p>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

function Facts({ venue: v, i18n }: { venue: VenueDetail; i18n: I18n }) {
  const { t, w, to, locale } = i18n;
  const at = `${v.location.lat},${v.location.lng}`;
  const place = to(withQuery('/map', { lat: v.location.lat, lng: v.location.lng, zoom: 17, city: v.citySlug }));
  const rows: [LucideIcon, string, ReactNode][] = [];
  rows.push([
    MapPin,
    v.address ? t.venue.address : t.venue.location,
    <>
      {v.address ? <span style={{ display: 'block' }}>{v.address}</span> : null}
      <span className="row">
        <Link href={place}>{w.venue.onMap}</Link>
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(at)}`} rel="noopener noreferrer">
          {t.venue.directions}
        </a>
      </span>
    </>,
  ]);
  if (v.status === 'active' && v.openingHours) {
    rows.push([
      Clock,
      t.venue.hours,
      <Hours key="hours" raw={v.openingHours} t={t} />,
    ]);
  }
  if (v.phone) {
    rows.push([
      Phone,
      t.venue.phone,
      <CountTap key="phone" venueId={v.id} type="call">
        <a href={phoneHref(v.phone)}>{v.phone}</a>
      </CountTap>,
    ]);
  }
  if (v.website) {
    rows.push([
      Globe,
      t.venue.website,
      <CountTap key="site" venueId={v.id} type="website">
        <a href={websiteHref(v.website)} rel="noopener noreferrer nofollow">
          {websiteLabel(v.website)}
        </a>
      </CountTap>,
    ]);
  }
  if (v.menuUrl) {
    rows.push([
      BookOpen,
      t.venueExtras.menu,
      <CountTap key="menu" venueId={v.id} type="menu">
        <a href={v.menuUrl} rel="noopener noreferrer nofollow">
          {t.venueExtras.menuValue}
        </a>
      </CountTap>,
    ]);
  }
  return (
    <section className="card stack" aria-labelledby="about">
      <h2 id="about">{w.venue.details}</h2>
      <PlacesMap venues={[v]} locale={locale} still label={w.map.where} />
      <dl className="facts">
        {rows.map(([Icon, label, value]) => (
          <div key={label} className="fact">
            <Icon size={21} aria-hidden />
            <div>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** For the venue's owner, under each review. */
function ReplyControls({ venue, review, i18n }: { venue: VenueDetail; review: VenueReview; i18n: I18n }) {
  const { t, locale } = i18n;
  const id = `reply-${review.id}`;
  return (
    <details>
      <summary>{review.ownerReply ? t.ownerReply.edit : t.ownerReply.reply}</summary>
      <div className="stack" style={{ paddingTop: 12 }}>
        <ActionForm action={saveReply.bind(null, locale, venue.id, review.id)} submit={t.ownerReply.send}>
          <div className="field">
            <label htmlFor={id}>{t.ownerReply.bodyLabel}</label>
            <textarea
              className="input"
              id={id}
              name="body"
              maxLength={2000}
              required
              defaultValue={review.ownerReply?.body}
              placeholder={t.ownerReply.placeholder}
            />
            <p className="small quiet">{t.ownerReply.publicNote}</p>
          </div>
        </ActionForm>
        {review.ownerReply ? (
          <ActionForm
            action={deleteReply.bind(null, locale, venue.id, review.id)}
            submit={t.ownerReply.delete}
            tone="link"
            confirm={`${t.ownerReply.deleteConfirmTitle}\n\n${t.ownerReply.deleteConfirmBody}`}
          />
        ) : null}
      </div>
    </details>
  );
}

type VenueReview = Parameters<typeof Review>[0]['review'];
