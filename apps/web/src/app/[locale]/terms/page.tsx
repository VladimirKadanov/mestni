import type { Metadata } from 'next';
import { Legal } from '~/components/Legal';
import { getI18n } from '~/lib/i18n';
import { pageMeta } from '~/lib/meta';

export async function generateMetadata({ params }: PageProps<'/[locale]/terms'>): Promise<Metadata> {
  const i18n = await getI18n(params);
  return pageMeta(i18n, '/terms', i18n.t.about.terms);
}

export default async function Page({ params }: PageProps<'/[locale]/terms'>) {
  return <Legal doc="terms" i18n={await getI18n(params)} />;
}
