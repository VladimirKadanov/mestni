'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import type { Locale } from '@/i18n/strings';
import { href, splitLocale } from '~/lib/routes';
import { Link } from './Link';

/** A menu link that knows when its page (or one below it) is open. */
export function NavLink({ href: target, children }: { href: string; children: ReactNode }) {
  const { path } = splitLocale(usePathname());
  const own = splitLocale(target.split('?')[0]!).path;
  // The ranking lives under each city: /sofia/rankings.
  const here = path === own || path.startsWith(`${own}/`) || (own === '/rankings' && /^\/[^/]+\/rankings(\/|$)/.test(path));
  return (
    <Link href={target} aria-current={here ? 'page' : undefined}>
      {children}
    </Link>
  );
}

/** The same page in the other language. */
export function LanguageLink({ to, label }: { to: Locale; label: string }) {
  const { path } = splitLocale(usePathname());
  const query = useSearchParams().toString();
  // A full page load, so <html lang> and every string change together.
  return (
    <a href={href(to, path) + (query ? `?${query}` : '')} hrefLang={to} lang={to}>
      {label}
    </a>
  );
}
