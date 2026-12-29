import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { fill } from '@/i18n/translate';
import { cuisineChips } from '@/lib/cuisines';
import { cityName, cuisineName } from '@/lib/format';
import { Link } from '~/components/Link';
import { Stitch } from '~/components/Stitch';
import { VenueCard, VenueTile } from '~/components/VenueCard';
import { publicCall } from '~/lib/api';
import { findCity, getCuisines } from '~/lib/data';
import { getI18n, type I18n } from '~/lib/i18n';
import { pageMeta } from '~/lib/meta';
import { withQuery } from '~/lib/routes';

type Props = PageProps<'/[locale]/[city]/rankings/[[...cuisine]]'>;

async function load(params: Props['params']) {
  const [i18n, { city: slug, cuisine: rest = [] }] = await Promise.all([getI18n(params), params]);
  const city = await findCity(slug);
  if (!city || rest.length > 1) notFound();
  const cuisines = await getCuisines(city);
  const cuisine = rest[0] ? cuisines.find((c) => c.slug === rest[0]) : null;
  if (cuisine === undefined) notFound();
  const names = { city: cityName(city, i18n.locale), cuisine: cuisine ? cuisineName(cuisine, i18n.locale) : '' };
  return { i18n, city, cuisines, cuisine, names, path: `/${city.slug}/rankings${cuisine ? `/${cuisine.slug}` : ''}` };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { i18n, cuisine, names, path } = await load(params);
  const { t, w } = i18n;
  const title = fill(cuisine ? w.meta.cuisine : t.rankings.heading, names);
  return pageMeta(i18n, path, title, fill(w.meta.cityDescription, names));
}

export default async function RankingPage({ params }: Props) {
  const { i18n, city, cuisines, cuisine, names } = await load(params);
  const { t, w, to, locale } = i18n;
  const base = `/${city.slug}/rankings`;
  const { items } = await publicCall((api) =>
    api.GET('/v1/rankings', { params: { query: { city: city.slug, limit: 50, ...(cuisine ? { cuisine: cuisine.slug } : {}) } } }),
  );
  // Three make a podium only when there is a list below it or all three are there.
  const top = items.length >= 3 ? items.slice(0, 3) : [];
  const rest = items.slice(top.length);
  return (
    <div className="wrap stack-lg">
      <header className="stack">
        <h1>{fill(cuisine ? t.rankings.headingCuisine : t.rankings.heading, names)}</h1>
        <p className="quiet">{t.rankings.explain}</p>
        <nav className="chips scroll" aria-label={w.home.byCuisine}>
          <Link className="chip" href={to(base)} aria-current={cuisine ? undefined : 'page'}>
            {t.rankings.allCuisines}
          </Link>
          {cuisineChips(cuisines, cuisine?.slug).map((c) => (
            <Link key={c.slug} className="chip" href={to(`${base}/${c.slug}`)} aria-current={c.slug === cuisine?.slug ? 'page' : undefined}>
              {cuisineName(c, locale)}
            </Link>
          ))}
        </nav>
      </header>
      {items.length ? (
        <ol className="stack">
          {top.length ? (
            <li>
              <ol className="podium">
                {top.map((v) => (
                  <li key={v.id}>
                    <VenueTile venue={v} i18n={i18n} heading="h2" rank={<Rank n={v.rank} i18n={i18n} />} />
                  </li>
                ))}
              </ol>
            </li>
          ) : null}
          {rest.map((v) => (
            <li key={v.id}>
              <VenueCard venue={v} i18n={i18n} heading="h2" rank={<Rank n={v.rank} i18n={i18n} />} />
            </li>
          ))}
        </ol>
      ) : (
        <div className="empty">
          <Stitch seed={cuisine?.slug ?? `${city.slug}5`} />
          <h2>{t.rankings.emptyTitle}</h2>
          <p>{fill(cuisine ? t.rankings.emptyCuisine : t.rankings.empty, names)}</p>
          <p>
            <Link className="btn" href={to(withQuery('/search', { city: city.slug, cuisine: cuisine?.slug }))}>
              {t.rankings.findPlaces}
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}

function Rank({ n, i18n }: { n: number; i18n: I18n }) {
  return (
    <span className="n" role="img" aria-label={fill(i18n.t.rankings.rank, { rank: n })}>
      {n}
    </span>
  );
}
