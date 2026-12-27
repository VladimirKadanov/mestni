import { redirect } from 'next/navigation';
import { defaultCity } from '~/lib/data';
import { getI18n } from '~/lib/i18n';

export default async function Rankings({ params }: PageProps<'/[locale]/rankings'>) {
  const { to } = await getI18n(params);
  redirect(to(`/${(await defaultCity()).slug}/rankings`));
}
