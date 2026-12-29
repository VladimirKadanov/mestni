/** The city the visitor chose last, so the next page and the next visit start there. */
export const CITY_COOKIE = 'mestni_city';

/** The same page for another city: `/sofia/offers` becomes `/varna/offers`. Pages about something else lead to the city's own page. */
export function inCity(path: string, query: string, slug: string, slugs: readonly string[]): string {
  const [, first, second] = path.split('/');
  if (path === '/search' || path === '/map') {
    const q = new URLSearchParams(query);
    // "Near me" and a place on the map belong to the old city; so does a page of its results.
    for (const k of ['lat', 'lng', 'radius', 'zoom', 'cursor']) q.delete(k);
    if (q.get('sort') === 'distance') q.delete('sort');
    q.set('city', slug);
    return `${path}?${q}`;
  }
  // Not the cuisine of a ranking: the other city may have no such places.
  if (slugs.includes(first ?? '') && (second === 'rankings' || second === 'offers')) return `/${slug}/${second}`;
  return `/${slug}`;
}

/** The city a page is about, when its address says so. */
export function cityOf(path: string, asked: string | null, slugs: readonly string[]): string | null {
  const first = path.split('/')[1] ?? '';
  if (slugs.includes(first)) return first;
  if ((path === '/search' || path === '/map') && asked && slugs.includes(asked)) return asked;
  return null;
}
