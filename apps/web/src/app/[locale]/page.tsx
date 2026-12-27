import type { Metadata } from 'next';
import { CityHome } from '~/components/CityHome';
import { defaultCity } from '~/lib/data';
import { getI18n } from '~/lib/i18n';
import { pageMeta } from '~/lib/meta';

export async function generateMetadata({ params }: PageProps<'/[locale]'>): Promise<Metadata> {
  const i18n = await getI18n(params);
  const title = `${i18n.t.appName}. ${i18n.t.tagline}`;
  return { ...pageMeta(i18n, '/', title, i18n.w.meta.siteDescription), title: { absolute: title } };
}

export default async function Home({ params }: PageProps<'/[locale]'>) {
  const i18n = await getI18n(params);
  return <CityHome city={await defaultCity()} i18n={i18n} heading={i18n.t.discover.title} />;
}
