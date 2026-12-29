import type { Metadata } from 'next';
import { fill } from '@/i18n/translate';
import { cuisineChips } from '@/lib/cuisines';
import { cityName, cuisineName, radiusLabel } from '@/lib/format';
import { Map } from 'lucide-react';
import { AutoForm } from '~/components/AutoForm';
import { Highlight } from '~/components/Highlight';
import { Link } from '~/components/Link';
import { NearMe } from '~/components/NearMe';
import { PlacesMap } from '~/components/PlacesMap';
import { RecentSearches } from '~/components/RecentSearches';
import { Stitch } from '~/components/Stitch';
import { VenueGrid } from '~/components/VenueCard';
import { pageOr, publicCall } from '~/lib/api';
import { defaultCity, findCity, getCities, getCuisines } from '~/lib/data';
import { getI18n } from '~/lib/i18n';
import { locateProblems } from '~/lib/locate';
import { pageMeta } from '~/lib/meta';
import { one, withQuery } from '~/lib/routes';
import { effectiveSort, RADII, readSearch, sortsFor } from '~/lib/search';

type Props = PageProps<'/[locale]/search'>;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const i18n = await getI18n(params);
  const city = (await findCity(one((await searchParams).city))) ?? (await defaultCity());
  const meta = pageMeta(i18n, '/search', fill(i18n.w.search.heading, { city: cityName(city, i18n.locale) }));
  // Endless combinations of the same places: city and ranking pages are for search engines.
  return { ...meta, robots: { index: false, follow: true } };
}

export default async function SearchPage({ params, searchParams }: Props) {
  const i18n = await getI18n(params);
  const { t, w, to, locale } = i18n;
  const raw = await searchParams;
  const s = readSearch(raw);
  const city = (await findCity(one(raw.city))) ?? (await defaultCity());
  const [cities, cuisines] = await Promise.all([getCities(), getCuisines(city)]);
  const cuisine = cuisines.find((c) => c.slug === s.cuisine);
  const sort = effectiveSort(s);

  const query = { city: city.slug, q: s.q, cuisine: cuisine?.slug, sort: s.sort };
  const near = s.near && { lat: s.near.lat, lng: s.near.lng, radius: s.near.radiusM };
  const link = (change: Parameters<typeof withQuery>[1]) => to(withQuery('/search', { ...query, ...near, ...change }));

  const page = await pageOr(
    s.cursor,
    link({}),
    publicCall((api) =>
      api.GET('/v1/venues', {
        params: {
          query: {
            // "Near me" means near, also just outside the city.
            ...(s.near ? s.near : { city: city.slug }),
            ...(s.q ? { q: s.q } : {}),
            ...(cuisine ? { cuisine: cuisine.slug } : {}),
            ...(s.cursor ? { cursor: s.cursor } : {}),
            sort,
            limit: 24,
          },
        },
      }),
    ),
  );
  const { items, nextCursor } = page;
  const wider = s.near && RADII.find((r) => r > s.near!.radiusM);
  const names = { city: cityName(city, locale), cuisine: cuisine ? cuisineName(cuisine, locale) : '', q: s.q ?? '' };

  return (
    <div className="wrap stack-lg">
      <header className="stack">
        <h1>{fill(w.search.heading, names)}</h1>
        <AutoForm className="filters" action={to('/search')} search key={JSON.stringify([query, near])}>
          <div className="field">
            <label htmlFor="q">{t.search.fieldLabel}</label>
            <input className="input" id="q" type="search" name="q" maxLength={100} defaultValue={s.q} placeholder={t.search.placeholder} />
          </div>
          <div className="field">
            <label htmlFor="city">{t.discover.cityLabel}</label>
            <select className="input" id="city" name="city" defaultValue={city.slug}>
              {cities.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {cityName(c, locale)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="cuisine">{t.discover.cuisineLabel}</label>
            <select className="input" id="cuisine" name="cuisine" defaultValue={cuisine?.slug ?? ''}>
              <option value="">{w.search.allCuisines}</option>
              {cuisineChips(cuisines, cuisine?.slug).map((c) => (
                <option key={c.slug} value={c.slug}>
                  {cuisineName(c, locale)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="sort">{w.search.sort}</label>
            <select className="input" id="sort" name="sort" defaultValue={sort}>
              {sortsFor(s).map((x) => (
                <option key={x} value={x}>
                  {w.search.sorts[x]}
                </option>
              ))}
            </select>
          </div>
          {near ? (
            <>
              <input type="hidden" data-near="" name="lat" value={near.lat} />
              <input type="hidden" data-near="" name="lng" value={near.lng} />
              <input type="hidden" data-near="" name="radius" value={near.radius} />
            </>
          ) : null}
          <button className="btn">{w.search.apply}</button>
        </AutoForm>
        <div className="chips">
          {s.near ? (
            <>
              {RADII.map((r) => (
                <Link key={r} className="chip" href={link({ radius: r })} aria-current={r === s.near!.radiusM ? 'true' : undefined}>
                  {fill(t.near.within, { distance: radiusLabel(r, locale) })}
                </Link>
              ))}
              <Link className="chip" href={link({ lat: null, lng: null, radius: null, sort: s.sort === 'distance' ? null : s.sort })}>
                {fill(w.search.nearMeOff, names)}
              </Link>
            </>
          ) : (
            <NearMe
              target={`${link({ sort: 'distance' })}&lat={lat}&lng={lng}`}
              label={w.search.nearMe}
              busyLabel={t.near.locating}
              problems={locateProblems(t)}
            />
          )}
          <Link
            className="chip"
            href={to(withQuery('/map', { city: city.slug, cuisine: cuisine?.slug, ...(near ? { lat: near.lat, lng: near.lng } : {}) }))}
          >
            <Map size={18} aria-hidden /> {w.search.onMap}
          </Link>
        </div>
        <RecentSearches q={s.q} base={to('/search')} city={city.slug} title={t.browse.recent} clear={t.common.clear} />
      </header>

      <div className={items.length ? 'split' : undefined}>
        <div className="stack-lg">
          {/* The API picks one from the whole city: near a person it could be far away. */}
          {s.near || s.cursor ? null : <Highlight city={city} cuisine={cuisine?.slug} i18n={i18n} />}

          {items.length ? (
            <VenueGrid venues={items} i18n={i18n} heading="h2" />
          ) : (
            <div className="empty">
              <Stitch seed={s.q ?? cuisine?.slug ?? city.slug} />
              <p>
                <b>
                  {s.q
                    ? fill(t.search.noResults, names)
                    : cuisine
                      ? fill(t.filters.cuisineEmpty, names)
                      : s.near
                        ? fill(t.near.empty, { distance: radiusLabel(s.near.radiusM, locale) })
                        : t.discover.empty}
                </b>
              </p>
              {s.q ? <p className="quiet">{t.search.hint}</p> : null}
              {cuisine ? (
                <Link className="btn second" href={link({ cuisine: null })}>
                  {t.filters.clearCuisine}
                </Link>
              ) : null}
              {wider ? (
                <Link className="btn second" href={link({ radius: wider })}>
                  {fill(t.near.widen, { distance: radiusLabel(wider, locale) })}
                </Link>
              ) : null}
            </div>
          )}

          {nextCursor || s.cursor ? (
            <nav className="row">
              {nextCursor ? (
                <Link className="btn second" href={link({ cursor: nextCursor })}>
                  {w.search.next}
                </Link>
              ) : null}
              {s.cursor ? <Link href={link({})}>{w.search.first}</Link> : null}
            </nav>
          ) : null}
        </div>
        {items.length ? (
          <div className="split-map">
            <PlacesMap venues={items} locale={locale} label={w.map.results} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
