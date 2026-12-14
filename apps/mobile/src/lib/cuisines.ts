/**
 * Cuisine chips. Plain TypeScript (no React Native) so it is unit-tested in Node.
 */
import type { CuisineWithCount } from './types';

/**
 * The cuisines worth a chip in a city: those with venues, biggest first
 * (ties by slug, so the order is stable). Without counts (an older server, or
 * no city) every cuisine stays, in the server's order. The selected cuisine
 * always keeps its chip, so a filter that is on can be seen and turned off.
 */
export function cuisineChips<C extends CuisineWithCount>(items: readonly C[], selected: string | null = null): C[] {
  if (!items.some((c) => c.venueCount != null)) return [...items];
  return items
    .filter((c) => (c.venueCount ?? 0) > 0 || c.slug === selected)
    .sort((a, b) => (b.venueCount ?? 0) - (a.venueCount ?? 0) || a.slug.localeCompare(b.slug));
}
