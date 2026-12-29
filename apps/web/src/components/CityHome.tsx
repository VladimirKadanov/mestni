import { ArrowRight, BadgeCheck, Map, Megaphone, Scale, Search, Tag } from 'lucide-react';
import Form from 'next/form';
import { fill, plural } from '@/i18n/translate';
import { cuisineChips } from '@/lib/cuisines';
import { cityName, cuisineName, venueName } from '@/lib/format';
import type { City } from '@/lib/types';
import { publicCall } from '~/lib/api';
import { getCuisines } from '~/lib/data';
import type { I18n } from '~/lib/i18n';
import { locateProblems } from '~/lib/locate';
import { withQuery } from '~/lib/routes';
import { CityChips } from './City';
import { Highlight } from './Highlight';
import { Link } from './Link';
import { NearMe } from './NearMe';
import { Offer } from './Offer';
import { Stitch } from './Stitch';
import { VenueGrid, VenueTile } from './VenueCard';

const TILES = 5;
const TRUST_ICONS = [Scale, BadgeCheck, Megaphone];

/** The front page and every city's page: search, the best places, cuisines, offers. */
export async function CityHome({ city, i18n, heading }: { city: City; i18n: I18n; heading: string }) {
  const { t, w, to, locale } = i18n;
  const [cuisines, top, offers] = await Promise.all([
    getCuisines(city),
    publicCall((api) => api.GET('/v1/venues', { params: { query: { city: city.slug, sort: 'top', limit: TILES + 6 } } })),
    publicCall((api) => api.GET('/v1/offers', { params: { query: { city: city.slug, limit: 3 } } })).catch(() => null),
  ]);
  const name = cityName(city, locale);
  const [tiles, rest] = [top.items.slice(0, TILES), top.items.slice(TILES)];
  return (
    <>
      <section className="hero">
        <Stitch seed={`${city.slug}5`} ground="paprika" className="hero-art" />
        <div className="wrap">
          <h1>{heading}</h1>
          <p className="hero-lead">{fill(w.home.intro, { city: name })}</p>
          <Form className="hero-search" action={to('/search')} role="search">
            <input type="hidden" name="city" value={city.slug} />
            <Search size={22} aria-hidden />
            <input type="search" name="q" maxLength={100} aria-label={w.home.searchLabel} placeholder={t.discover.searchPlaceholder} />
            <button className="btn dark">{w.home.searchButton}</button>
          </Form>
          <div className="hero-links">
            <NearMe
              target={to(withQuery('/search', { city: city.slug, sort: 'distance' })) + '&lat={lat}&lng={lng}'}
              label={t.near.toggle}
              busyLabel={t.near.locating}
              problems={locateProblems(t)}
            />
            <Link className="chip" href={to(withQuery('/map', { city: city.slug }))}>
              <Map size={18} aria-hidden /> {w.search.onMap}
            </Link>
            <Link className="chip" href={to(`/${city.slug}/offers`)}>
              <Tag size={18} aria-hidden /> {t.offers.title}
            </Link>
          </div>
        </div>
      </section>

      <div className="wrap stack-xl">
        <section className="stack">
          <CityChips label={w.home.cities} />
          <div className="head-row">
            <h2>{fill(w.home.top, { city: name })}</h2>
            <Link className="more" href={to(`/${city.slug}/rankings`)}>
              {w.home.seeRanking} <ArrowRight size={18} aria-hidden />
            </Link>
          </div>
          {tiles.length ? (
            <ul className="leaders">
              {tiles.map((v) => (
                <li key={v.id}>
                  <VenueTile venue={v} i18n={i18n} />
                </li>
              ))}
            </ul>
          ) : (
            <p>{t.discover.empty}</p>
          )}
          {rest.length ? <VenueGrid venues={rest} i18n={i18n} /> : null}
        </section>

        <Highlight city={city} i18n={i18n} />

        <section className="stack">
          <div className="head-row">
            <h2>{w.home.byCuisine}</h2>
            <Link className="more" href={to(withQuery('/search', { city: city.slug }))}>
              {w.home.allCuisines} <ArrowRight size={18} aria-hidden />
            </Link>
          </div>
          <ul className="cuisines">
            {cuisineChips(cuisines).map((c) => (
              <li key={c.slug}>
                <Link href={to(withQuery('/search', { city: city.slug, cuisine: c.slug }))}>
                  <Stitch seed={c.slug} />
                  <span>
                    <b>{cuisineName(c, locale)}</b>
                    <span className="small quiet">{plural(w.home.places, c.venueCount ?? 0, locale)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {offers?.items.length ? (
          <section className="stack">
            <div className="head-row">
              <h2>{fill(t.offers.entry, { city: name })}</h2>
              <Link className="more" href={to(`/${city.slug}/offers`)}>
                {w.offers.all} <ArrowRight size={18} aria-hidden />
              </Link>
            </div>
            <ul className="offers">
              {offers.items.map((o) => (
                <li key={o.id}>
                  <Offer offer={o} i18n={i18n} venue={<Link href={to(`/venue/${o.venue.id}`)}>{venueName(o.venue, locale)}</Link>} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>

      <section className="trust">
        <div className="wrap">
          <h2>{w.home.trustTitle}</h2>
          <ul>
            {w.home.trust.map(([title, body], i) => {
              const Icon = TRUST_ICONS[i]!;
              return (
                <li key={title}>
                  <Icon size={30} strokeWidth={1.75} aria-hidden />
                  <h3>{title}</h3>
                  <p>{body}</p>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="wrap owner-strip">
        <div>
          <h2>{w.home.ownerTitle}</h2>
          <p>{w.home.ownerBody}</p>
        </div>
        <Link className="btn" href={to('/business')}>
          {w.home.ownerLink}
        </Link>
      </section>
    </>
  );
}
