'use client';

import { useEffect, useState } from 'react';
import { addRecent, parseRecent } from '@/lib/recentSearches';
import { withQuery } from '~/lib/routes';
import { Link } from './Link';

const KEY = 'mestni.recentSearches';

/** The last few searches, kept in this browser only. Remembers `q`, or lists the earlier ones when there is none. */
export function RecentSearches({ q, base, city, title, clear }: { q?: string; base: string; city: string; title: string; clear: string }) {
  const [list, setList] = useState<string[]>([]);
  useEffect(() => {
    // Storage can be switched off in the browser; then there is nothing to remember.
    try {
      const saved = parseRecent(localStorage.getItem(KEY));
      if (q) localStorage.setItem(KEY, JSON.stringify(addRecent(saved, q)));
      setList(saved);
    } catch {
      setList([]);
    }
  }, [q]);
  if (q || !list.length) return null;
  return (
    <section className="stack-sm" aria-labelledby="recent">
      <h2 id="recent" className="label">
        {title}
      </h2>
      <div className="chips">
        {list.map((text) => (
          <Link key={text} className="chip" href={withQuery(base, { city, q: text })}>
            {text}
          </Link>
        ))}
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            try {
              localStorage.removeItem(KEY);
            } catch {
              // Switched off since the page opened: nothing is kept.
            }
            setList([]);
            // This button goes away: leave people at the search, not at the top of the page.
            document.getElementById('q')?.focus();
          }}
        >
          {clear}
        </button>
      </div>
    </section>
  );
}
