import '../globals.css';
import { CalendarDays, Heart, LogOut, MessageSquareText, ShieldCheck, Store } from 'lucide-react';
import type { Metadata, Viewport } from 'next';
import { Suspense, type ReactNode } from 'react';
import { cityName } from '@/lib/format';
import { signOut } from '~/actions/auth';
import { ActionForm } from '~/components/ActionForm';
import { Avatar } from '~/components/Avatar';
import { CityMenu, CityProvider } from '~/components/City';
import { Mark } from '~/components/Mark';
import { Menu } from '~/components/Menu';
import { Link } from '~/components/Link';
import { HeadSearch, LanguageLink, MainNav, TabBar } from '~/components/nav';
import { Stitch } from '~/components/Stitch';
import { getMe } from '~/lib/api';
import { defaultCity, getCities } from '~/lib/data';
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

export const viewport: Viewport = { themeColor: '#FAF5EE', viewportFit: 'cover' };

export default async function Layout({ children, params }: Props) {
  const { t, w, to, locale } = await getI18n(params);
  // The frame must stand even when the API is down: the error page needs it.
  const [me, cities, city] = await Promise.all([
    getMe().catch(() => null),
    getCities().catch(() => []),
    defaultCity().then((c) => c.slug, () => ''),
  ]);
  return (
    <html lang={locale}>
      <body>
        <a className="skip" href="#main">
          {w.nav.skip}
        </a>
        <CityProvider cities={cities.map((c) => ({ slug: c.slug, name: cityName(c, locale) }))} remembered={city}>
          <header className="site-head">
            <div className="wrap">
              <Link className="brand" href={to('/')}>
                <Mark />
                {t.appName}
              </Link>
              <Suspense>
                <CityMenu label={t.discover.cityLabel} />
                <nav className="site-nav" aria-label={w.nav.main}>
                  <MainNav words={{ rankings: w.nav.rankings, map: w.nav.map, offers: t.offers.title, business: w.nav.business }} />
                </nav>
                <HeadSearch action={to('/search')} label={w.home.searchLabel} placeholder={t.discover.searchPlaceholder} />
              </Suspense>
              <div className="site-tools">
                <Suspense>
                  <LanguageLink to={locale === 'bg' ? 'en' : 'bg'} label={w.nav.otherLanguage} short={locale === 'bg' ? 'EN' : 'БГ'} />
                  {me ? (
                    <Menu className="account" name={w.nav.account} label={<Avatar name={me.displayName ?? me.email} />}>
                      <p className="menu-who">
                        <b>{me.displayName ?? t.profile.title}</b>
                        <span className="small quiet">{me.email}</span>
                      </p>
                      <Link className="menu-item" href={to('/profile')}>
                        <MessageSquareText size={19} aria-hidden /> {t.profile.myReviews}
                      </Link>
                      <Link className="menu-item" href={to('/lists')}>
                        <Heart size={19} aria-hidden /> {t.lists.title}
                      </Link>
                      <Link className="menu-item" href={to('/reservations')}>
                        <CalendarDays size={19} aria-hidden /> {t.reservations.mine}
                      </Link>
                      {me.ownedVenues.length ? (
                        <Link className="menu-item" href={to('/business')}>
                          <Store size={19} aria-hidden /> {w.business.yourVenues}
                        </Link>
                      ) : null}
                      {me.role === 'admin' ? (
                        <Link className="menu-item" href={to('/admin')}>
                          <ShieldCheck size={19} aria-hidden /> {t.admin.title}
                        </Link>
                      ) : null}
                      <ActionForm
                        className="menu-form"
                        action={signOut.bind(null, locale)}
                        submit={
                          <>
                            <LogOut size={19} aria-hidden /> {t.profile.signOut}
                          </>
                        }
                        tone="item"
                      />
                    </Menu>
                  ) : (
                    <Link className="btn slim" href={to('/sign-in')}>
                      {t.auth.signIn}
                    </Link>
                  )}
                </Suspense>
              </div>
            </div>
          </header>
          <main id="main">{children}</main>
          <footer className="site-foot">
            <Stitch seed="mestni3" ground="pine" band className="frieze" />
            <div className="wrap">
              <div className="stack-sm">
                <p className="brand">
                  <Mark color="var(--linen)" />
                  {t.appName}
                </p>
                <p className="foot-line">{t.tagline}</p>
              </div>
              <nav aria-label={t.discover.cityLabel}>
                <h2>{w.home.cities}</h2>
                <ul>
                  {cities.map((c) => (
                    <li key={c.slug}>
                      <Link href={to(`/${c.slug}`)}>{cityName(c, locale)}</Link>
                    </li>
                  ))}
                </ul>
              </nav>
              <nav aria-label={w.nav.guide}>
                <h2>{w.nav.guide}</h2>
                <ul>
                  <li>
                    <Link href={to('/rankings')}>{w.nav.rankings}</Link>
                  </li>
                  <li>
                    <Link href={to('/map')}>{w.nav.map}</Link>
                  </li>
                  <li>
                    <Link href={to('/search')}>{w.nav.search}</Link>
                  </li>
                  <li>
                    <Link href={to('/business')}>{w.nav.business}</Link>
                  </li>
                </ul>
              </nav>
              <nav aria-label={w.nav.about}>
                <h2>{w.nav.about}</h2>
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
          <Suspense>
            <TabBar
              label={w.nav.main}
              words={{ discover: t.tabs.discover, search: t.tabs.search, map: t.tabs.map, rankings: w.nav.rankings, profile: me ? t.tabs.profile : t.auth.signIn }}
            />
          </Suspense>
        </CityProvider>
      </body>
    </html>
  );
}
