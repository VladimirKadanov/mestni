'use client';

import { Compass, Map, Search, Trophy, UserRound } from 'lucide-react';
import Form from 'next/form';
import { usePathname, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import type { Locale } from '@/i18n/strings';
import { href, splitLocale, withQuery } from '~/lib/routes';
import { useCity } from './City';
import { Link } from './Link';

type Place = 'discover' | 'search' | 'map' | 'rankings' | 'offers' | 'business' | 'profile';

/** Which part of the site an address belongs to. */
function placeOf(path: string): Place | null {
  const [, first = '', second] = path.split('/');
  if (second === 'rankings' || first === 'rankings') return 'rankings';
  if (second === 'offers' && first !== 'business') return 'offers';
  if (first === 'search' || first === 'map' || first === 'business') return first;
  if (['profile', 'lists', 'reservations', 'admin', 'sign-in', 'welcome'].includes(first)) return 'profile';
  return first === '' || !second ? 'discover' : null;
}

function useMenu() {
  const { path, locale } = splitLocale(usePathname());
  const { slug } = useCity();
  const here = path === '/privacy' || path === '/terms' ? null : placeOf(path);
  const to = (p: string) => href(locale, p);
  const targets: Record<Place, string> = {
    discover: to('/'),
    search: to(withQuery('/search', { city: slug })),
    map: to(withQuery('/map', { city: slug })),
    rankings: to(slug ? `/${slug}/rankings` : '/rankings'),
    offers: to(slug ? `/${slug}/offers` : '/'),
    business: to('/business'),
    profile: to('/profile'),
  };
  return { here, targets, path };
}

export function MainNav({ words }: { words: Partial<Record<Place, string>> }) {
  const { here, targets } = useMenu();
  return (Object.keys(words) as Place[]).map((p) => (
    <Link key={p} href={targets[p]} aria-current={p === here ? 'page' : undefined}>
      {words[p]}
    </Link>
  ));
}

const ICONS = { discover: Compass, search: Search, map: Map, rankings: Trophy, profile: UserRound };

/** The bar at the bottom of a phone, like in the app. */
export function TabBar({ label, words }: { label: string; words: Record<keyof typeof ICONS, string> }) {
  const { here, targets } = useMenu();
  return (
    <nav className="tabbar" aria-label={label}>
      {(Object.keys(ICONS) as (keyof typeof ICONS)[]).map((p) => {
        const Icon = ICONS[p];
        return (
          <Link key={p} href={targets[p]} aria-current={p === here ? 'page' : undefined}>
            <Icon size={23} aria-hidden />
            {words[p]}
          </Link>
        );
      })}
    </nav>
  );
}

/** Search from any page. The front pages and Search have a field of their own. */
export function HeadSearch({ action, label, placeholder }: { action: string; label: string; placeholder: string }) {
  const { here } = useMenu();
  const { slug } = useCity();
  if (here === 'discover' || here === 'search') return null;
  return (
    <Form className="head-search" action={action} role="search">
      <Search size={18} aria-hidden />
      <input type="hidden" name="city" value={slug} />
      <input type="search" name="q" maxLength={100} aria-label={label} placeholder={placeholder} />
    </Form>
  );
}

/** The same page in the other language. */
export function LanguageLink({ to, label, short }: { to: Locale; label: string; short: ReactNode }) {
  const { path } = splitLocale(usePathname());
  const query = useSearchParams().toString();
  // A full page load, so <html lang> and every string change together.
  return (
    <a href={href(to, path) + (query ? `?${query}` : '')} hrefLang={to} lang={to} aria-label={label} title={label}>
      {short}
    </a>
  );
}
