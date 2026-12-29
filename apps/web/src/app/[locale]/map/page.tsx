import type { Metadata } from 'next';
import { cuisineChips } from '@/lib/cuisines';
import { cityName, cuisineName } from '@/lib/format';
import { AutoForm } from '~/components/AutoForm';
import { Link } from '~/components/Link';
import { MapView } from '~/components/MapView';
import { defaultCity, findCity, getCuisines } from '~/lib/data';
import { mapStart } from '~/lib/geo';
import { getI18n } from '~/lib/i18n';
import { locateProblems } from '~/lib/locate';
import { pageMeta } from '~/lib/meta';
import { one, withQuery } from '~/lib/routes';

type Props = PageProps<'/[locale]/map'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const i18n = await getI18n(params);
  return pageMeta(i18n, '/map', i18n.w.map.title);
}

export default async function MapPage({ params, searchParams }: Props) {
  const { t, w, to, locale } = await getI18n(params);
  const q = await searchParams;
  const city = (await findCity(one(q.city))) ?? (await defaultCity());
  const cuisines = await getCuisines(city);
  const cuisine = cuisines.find((c) => c.slug === one(q.cuisine));
  const list = to(withQuery('/search', { city: city.slug, cuisine: cuisine?.slug }));
  return (
    <div className="map-page">
      <div className="wrap map-bar">
        <h1>
          {w.map.title}: {cuisine ? cuisineName(cuisine, locale) : cityName(city, locale)}
        </h1>
        <AutoForm action={to('/map')} key={cuisine?.slug ?? ''}>
          <input type="hidden" name="city" value={city.slug} />
          <select className="input" name="cuisine" defaultValue={cuisine?.slug ?? ''} aria-label={t.discover.cuisineLabel}>
            <option value="">{w.search.allCuisines}</option>
            {cuisineChips(cuisines, cuisine?.slug).map((c) => (
              <option key={c.slug} value={c.slug}>
                {cuisineName(c, locale)}
              </option>
            ))}
          </select>
          <noscript>
            <button className="btn slim">{w.search.apply}</button>
          </noscript>
        </AutoForm>
        <Link href={list}>{w.map.asList}</Link>
      </div>
      <MapView
        locale={locale}
        start={mapStart(one(q.lat), one(q.lng), one(q.zoom), city.center)}
        cuisine={cuisine?.slug ?? null}
        listHref={list}
        problems={locateProblems(t)}
      />
    </div>
  );
}
