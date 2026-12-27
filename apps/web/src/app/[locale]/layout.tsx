import '../globals.css';
import type { Metadata, Viewport } from 'next';
import { Suspense, type ReactNode } from 'react';
import { Mark } from '~/components/Mark';
import { Link } from '~/components/Link';
import { LanguageLink, NavLink } from '~/components/nav';
import { getMe } from '~/lib/api';
import { siteUrl } from '~/lib/env';
import { getI18n } from '~/lib/i18n';

export const dynamic = 'force-dynamic';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { t, w, locale } = await getI18n(params);
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: `${t.appName}. ${t.tagline}`, template: `%s | ${t.appName}` },
    description: w.meta.siteDescription,
    openGraph: { siteName: t.appName, type: 'website', locale: locale === 'bg' ? 'bg_BG' : 'en_GB' },
  };
}

export const viewport: Viewport = { themeColor: '#FAF5EE' };

export default async function Layout({ children, params }: Props) {
  const { t, w, to, locale } = await getI18n(params);
  // The frame must stand even when the API is down: the error page needs it.
  const me = await getMe().catch(() => null);
  return (
    <html lang={locale}>
      <body>
        <a className="skip" href="#main">
          {w.nav.skip}
        </a>
        <header className="site-head">
          <div className="wrap">
            <Link className="brand" href={to('/')}>
              <Mark />
              {t.appName}
            </Link>
            <nav className="site-nav" aria-label={w.nav.main}>
              <Suspense>
                <NavLink href={to('/search')}>{w.nav.search}</NavLink>
                <NavLink href={to('/rankings')}>{w.nav.rankings}</NavLink>
                <NavLink href={to('/map')}>{w.nav.map}</NavLink>
                {me ? <NavLink href={to('/lists')}>{w.nav.lists}</NavLink> : null}
                <NavLink href={to('/business')}>{w.nav.business}</NavLink>
              </Suspense>
            </nav>
            <div className="site-tools">
              <Suspense>
                <LanguageLink to={locale === 'bg' ? 'en' : 'bg'} label={w.nav.otherLanguage} />
              </Suspense>
              {me ? <Link href={to('/profile')}>{w.nav.profile}</Link> : <Link href={to('/sign-in')}>{t.auth.signIn}</Link>}
            </div>
          </div>
        </header>
        <main id="main">{children}</main>
        <footer className="site-foot">
          <div className="wrap">
            <p>{t.tagline}</p>
            <nav aria-label={w.nav.footer}>
              <ul>
                <li>
                  <Link href={to('/privacy')}>{t.about.privacy}</Link>
                </li>
                <li>
                  <Link href={to('/terms')}>{t.about.terms}</Link>
                </li>
                <li>
                  <a href="https://www.openstreetmap.org/copyright" rel="noopener">
                    {t.about.osm}
                  </a>
                </li>
              </ul>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
