import { fill, plural } from '@/i18n/translate';
import { cuisineChips } from '@/lib/cuisines';
import { cityName, cuisineName, venueName } from '@/lib/format';
import type { City } from '@/lib/types';
import { publicCall } from '~/lib/api';
import { getCities, getCuisines } from '~/lib/data';
import type { I18n } from '~/lib/i18n';
import { withQuery } from '~/lib/routes';
import { Highlight } from './Highlight';
import { Link } from './Link';
import { Offer } from './Offer';
import { VenueGrid } from './VenueCard';

/** The front page and every city's page: search, the best places, cuisines. */
export async function CityHome({ city, i18n, heading }: { city: City; i18n: I18n; heading: string }) {
  const { t, w, to, locale } = i18n;
  const [cities, cuisines, top, offers] = await Promise.all([
    getCities(),
    getCuisines(city),
    publicCall((api) => api.GET('/v1/venues', { params: { query: { city: city.slug, sort: 'top', limit: 12 } } })),
    publicCall((api) => api.GET('/v1/offers', { params: { query: { city: city.slug, limit: 3 } } })).catch(() => null),
  ]);
  const name = cityName(city, locale);
  return (
    <div className="wrap stack-lg">
      <section className="hero">
        <h1>{heading}</h1>
        <form className="searchbar" action={to('/search')} role="search">
          <input type="hidden" name="city" value={city.slug} />
          <input
            className="input"
            type="search"
            name="q"
            maxLength={100}
            aria-label={w.home.searchLabel}
            placeholder={t.discover.searchPlaceholder}
          />
          <button className="btn">{w.home.searchButton}</button>
        </form>
        {cities.length > 1 ? (
          <nav className="chips" aria-label={w.home.cities}>
            {cities.map((c) => (
              <Link key={c.slug} className="chip" href={to(`/${c.slug}`)} aria-current={c.slug === city.slug ? 'true' : undefined}>
                {cityName(c, locale)}
              </Link>
            ))}
          </nav>
        ) : null}
      </section>

      <Highlight city={city} i18n={i18n} />

      <section className="stack">
        <div className="row between">
          <h2>{fill(w.home.top, { city: name })}</h2>
          <Link href={to(`/${city.slug}/rankings`)}>{w.home.seeRanking}</Link>
        </div>
        {top.items.length ? <VenueGrid venues={top.items} i18n={i18n} /> : <p>{t.discover.empty}</p>}
      </section>

      {offers?.items.length ? (
        <section className="stack">
          <div className="row between">
            <h2>{fill(t.offers.entry, { city: name })}</h2>
            <Link href={to(`/${city.slug}/offers`)}>{w.offers.all}</Link>
          </div>
          <ul className="venues">
            {offers.items.map((o) => (
              <li key={o.id}>
                <Offer offer={o} i18n={i18n} venue={<Link href={to(`/venue/${o.venue.id}`)}>{venueName(o.venue, locale)}</Link>} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="stack">
        <h2>{w.home.byCuisine}</h2>
        <ul className="chips">
          {cuisineChips(cuisines).map((c) => (
            <li key={c.slug}>
              <Link className="chip" href={to(withQuery('/search', { city: city.slug, cuisine: c.slug }))}>
                {cuisineName(c, locale)} <span aria-label={plural(w.home.places, c.venueCount ?? 0, locale)}>{c.venueCount}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="owner-strip">
        <div>
          <h2>{w.home.ownerTitle}</h2>
          <p>{w.home.ownerBody}</p>
        </div>
        <Link className="btn second" href={to('/business')}>
          {w.home.ownerLink}
        </Link>
      </section>
    </div>
  );
}
