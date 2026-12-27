import type { MetadataRoute } from 'next';
import { siteUrl } from '~/lib/env';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  const closed = ['/api/', '/sign-in', '/profile', '/lists', '/report/', '/welcome', '/business/venues/'];
  return {
    rules: { userAgent: '*', allow: '/', disallow: [...closed, ...closed.map((p) => `/en${p}`)] },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
