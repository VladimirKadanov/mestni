import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { fill } from '@/i18n/translate';
import { cityName } from '@/lib/format';
import { CityHome } from '~/components/CityHome';
import { findCity } from '~/lib/data';
import { getI18n } from '~/lib/i18n';
import { pageMeta } from '~/lib/meta';

async function load(params: PageProps<'/[locale]/[city]'>['params']) {
  const [i18n, { city: slug }] = await Promise.all([getI18n(params), params]);
  const city = await findCity(slug);
  if (!city) notFound();
  return { i18n, city, name: cityName(city, i18n.locale) };
}

export async function generateMetadata({ params }: PageProps<'/[locale]/[city]'>): Promise<Metadata> {
  const { i18n, city, name } = await load(params);
  const { w } = i18n;
  return pageMeta(i18n, `/${city.slug}`, fill(w.meta.city, { city: name }), fill(w.meta.cityDescription, { city: name }));
}

export default async function CityPage({ params }: PageProps<'/[locale]/[city]'>) {
  const { i18n, city, name } = await load(params);
  return <CityHome city={city} i18n={i18n} heading={fill(i18n.w.meta.city, { city: name })} />;
}
