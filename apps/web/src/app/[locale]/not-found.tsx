import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Problem } from '~/components/Problem';
import { isLocale } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';
import { webStrings } from '~/lib/strings';

/** Next gives this page no params; the proxy says which language the address is in. */
export async function generateMetadata(): Promise<Metadata> {
  const locale = (await headers()).get('x-locale') ?? '';
  return privateMeta(webStrings[isLocale(locale) ? locale : 'bg'].error.notFoundTitle);
}

export default function NotFound() {
  return <Problem kind="missing" />;
}
