import type { MetadataRoute } from 'next';
import { cuisineChips } from '@/lib/cuisines';
import { publicCall } from '~/lib/api';
import { getCities, getCuisines } from '~/lib/data';
import { siteUrl } from '~/lib/env';
import { href } from '~/lib/routes';

export const dynamic = 'force-dynamic';

/** All of Bulgaria: a box lets the API send 200 venues at a time instead of 50. */
const BULGARIA = '22.2,41.1,28.8,44.3';
/** A sitemap file holds 50 000 addresses; two languages per page. */
const MAX_VENUES = 24_000;

let kept: { until: number; paths: Promise<string[]> } | null = null;

async function allPaths(): Promise<string[]> {
  const paths = ['/', '/business', '/privacy', '/terms'];
  for (const city of await getCities()) {
    paths.push(`/${city.slug}`, `/${city.slug}/rankings`);
    for (const c of cuisineChips(await getCuisines(city))) paths.push(`/${city.slug}/rankings/${c.slug}`);
  }
  let cursor: string | null = null;
  let count = 0;
  do {
    const page: { items: { id: string }[]; nextCursor: string | null } = await publicCall((api) =>
      api.GET('/v1/venues', { params: { query: { bbox: BULGARIA, sort: 'newest', limit: 200, ...(cursor ? { cursor } : {}) } } }),
    );
    for (const v of page.items) paths.push(`/venue/${v.id}`);
    count += page.items.length;
    cursor = page.nextCursor;
  } while (cursor && count < MAX_VENUES);
  return paths;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!kept || kept.until < Date.now()) {
    kept = { until: Date.now() + 6 * 3_600_000, paths: allPaths() };
    kept.paths.catch(() => (kept = null));
  }
  const base = siteUrl();
  return (await kept.paths).flatMap((path) => {
    const languages = { bg: base + href('bg', path), en: base + href('en', path) };
    return [
      { url: languages.bg, alternates: { languages } },
      { url: languages.en, alternates: { languages } },
    ];
  });
}
