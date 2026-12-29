import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { fill } from '@/i18n/translate';
import { cityName, venueName } from '@/lib/format';
import { CityChips } from '~/components/City';
import { Link } from '~/components/Link';
import { Offer } from '~/components/Offer';
import { Stitch } from '~/components/Stitch';
import { pageOr, publicCall } from '~/lib/api';
import { findCity } from '~/lib/data';
import { getI18n } from '~/lib/i18n';
import { pageMeta } from '~/lib/meta';
import { one, withQuery } from '~/lib/routes';

type Props = PageProps<'/[locale]/[city]/offers'>;

async function load(params: Props['params']) {
  const [i18n, { city: slug }] = await Promise.all([getI18n(params), params]);
  const city = await findCity(slug);
  if (!city) notFound();
  return { i18n, city, path: `/${city.slug}/offers`, title: fill(i18n.t.offers.entry, { city: cityName(city, i18n.locale) }) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { i18n, path, title } = await load(params);
  return pageMeta(i18n, path, title, i18n.t.offers.intro);
}

export default async function Offers({ params, searchParams }: Props) {
  const { i18n, city, path, title } = await load(params);
  const { t, w, to, locale } = i18n;
  const cursor = one((await searchParams).cursor);
  const { items, nextCursor } = await pageOr(
    cursor,
    to(path),
    publicCall((api) => api.GET('/v1/offers', { params: { query: { city: city.slug, limit: 24, ...(cursor ? { cursor } : {}) } } })),
  );
  return (
    <div className="wrap stack-lg">
      <header className="stack-sm">
        <p className="crumbs">
          <Link href={to(`/${city.slug}`)}>{cityName(city, locale)}</Link>
        </p>
        <h1>{title}</h1>
        <p className="quiet">{t.offers.intro}</p>
      </header>
      <CityChips label={w.home.cities} />
      {items.length ? (
        <ul className="offers">
          {items.map((o) => (
            <li key={o.id}>
              <Offer offer={o} i18n={i18n} heading="h2" venue={<Link href={to(`/venue/${o.venue.id}`)}>{venueName(o.venue, locale)}</Link>} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty">
          <Stitch seed={`${city.slug}5`} />
          <p>{t.offers.empty}</p>
        </div>
      )}
      {nextCursor || cursor ? (
        <nav className="row">
          {nextCursor ? (
            <Link className="btn second" href={to(withQuery(path, { cursor: nextCursor }))}>
              {w.offers.next}
            </Link>
          ) : null}
          {cursor ? <Link href={to(path)}>{w.search.first}</Link> : null}
        </nav>
      ) : null}
    </div>
  );
}
