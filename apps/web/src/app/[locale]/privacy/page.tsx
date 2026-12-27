import type { Metadata } from 'next';
import { Legal } from '~/components/Legal';
import { getI18n } from '~/lib/i18n';
import { pageMeta } from '~/lib/meta';

export async function generateMetadata({ params }: PageProps<'/[locale]/privacy'>): Promise<Metadata> {
  const i18n = await getI18n(params);
  return pageMeta(i18n, '/privacy', i18n.t.about.privacy);
}

export default async function Page({ params }: PageProps<'/[locale]/privacy'>) {
  return <Legal doc="privacy" i18n={await getI18n(params)} />;
}
