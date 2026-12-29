'use client';

import { ChevronDown, MapPin } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { CITY_COOKIE, cityOf, inCity } from '~/lib/city';
import { href, splitLocale } from '~/lib/routes';
import { Link } from './Link';
import { Menu } from './Menu';

export interface CityName {
  slug: string;
  name: string;
}

const Chosen = createContext<{ cities: CityName[]; chosen: string; choose: (slug: string) => void }>({ cities: [], chosen: '', choose: () => {} });

/** Holds the city chosen last: the header stays in place between pages, so the cookie alone would come too late for it. */
export function CityProvider({ cities, remembered, children }: { cities: CityName[]; remembered: string; children: ReactNode }) {
  const [chosen, setChosen] = useState(remembered);
  const choose = (slug: string) => {
    setChosen(slug);
    document.cookie = `${CITY_COOKIE}=${slug}; path=/; max-age=31536000; samesite=lax`;
  };
  return <Chosen value={{ cities, chosen, choose }}>{children}</Chosen>;
}

/** The city of the open page, else the one chosen last. */
export function useCity() {
  const { cities, chosen, choose } = useContext(Chosen);
  const { path, locale } = splitLocale(usePathname());
  const query = useSearchParams();
  const slugs = cities.map((c) => c.slug);
  const slug = cityOf(path, query.get('city'), slugs) ?? chosen;
  return {
    cities,
    slug,
    choose,
    name: cities.find((c) => c.slug === slug)?.name ?? '',
    linkTo: (to: string) => href(locale, inCity(path, query.toString(), to, slugs)),
  };
}

function CityLinks({ className }: { className: string }) {
  const { cities, slug, choose, linkTo } = useCity();
  return cities.map((c) => (
    <Link key={c.slug} className={className} href={linkTo(c.slug)} aria-current={c.slug === slug ? 'true' : undefined} onClick={() => choose(c.slug)}>
      {c.name}
    </Link>
  ));
}

export function CityMenu({ label }: { label: string }) {
  const { cities, name } = useCity();
  if (cities.length < 2) return null;
  return (
    <Menu
      className="city-menu"
      name={`${label}: ${name}`}
      label={
        <>
          <MapPin size={18} aria-hidden /> {name} <ChevronDown size={16} aria-hidden />
        </>
      }
    >
      <CityLinks className="menu-item" />
    </Menu>
  );
}

export function CityChips({ label }: { label: string }) {
  const { cities } = useCity();
  if (cities.length < 2) return null;
  return (
    <nav className="chips scroll" aria-label={label}>
      <CityLinks className="chip" />
    </nav>
  );
}
