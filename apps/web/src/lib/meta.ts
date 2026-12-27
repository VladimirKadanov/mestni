import type { Metadata } from 'next';
import type { I18n } from './i18n';
import { href } from './routes';

/** Title, description, and the canonical address with its twin in the other language. */
export function pageMeta(i18n: I18n, path: string, title: string, description?: string, image?: string): Metadata {
  return {
    title,
    ...(description ? { description } : {}),
    alternates: { canonical: i18n.to(path), languages: { bg: href('bg', path), en: href('en', path), 'x-default': href('bg', path) } },
    openGraph: {
      title,
      ...(description ? { description } : {}),
      url: i18n.to(path),
      siteName: i18n.t.appName,
      type: 'website',
      locale: i18n.locale === 'bg' ? 'bg_BG' : 'en_GB',
      ...(image ? { images: [image] } : {}),
    },
  };
}

/** Pages about one person or one form: not for search engines. */
export function privateMeta(title: string): Metadata {
  return { title, robots: { index: false, follow: false } };
}
