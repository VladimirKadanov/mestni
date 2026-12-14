import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db.js';
import { notFound, parse } from '../lib/errors.js';

const cuisinesQuery = z.object({ city: z.string().min(1).max(50).optional() });

export function referenceRoutes(app: FastifyInstance, { db }: { db: Db }) {
  app.get('/v1/cities', async (_req, reply) => {
    const { rows } = await db.query<{
      id: number;
      slug: string;
      name_bg: string;
      name_en: string;
      lat: number;
      lng: number;
    }>(
      `select id, slug, name_bg, name_en, st_y(center::geometry) as lat, st_x(center::geometry) as lng
         from cities order by id`,
    );
    reply.header('cache-control', 'public, max-age=3600');
    return {
      items: rows.map((c) => ({
        id: c.id,
        slug: c.slug,
        nameBg: c.name_bg,
        nameEn: c.name_en,
        center: { lat: c.lat, lng: c.lng },
      })),
    };
  });

  app.get('/v1/cuisines', async (req, reply) => {
    const q = parse(cuisinesQuery, req.query);
    if (!q.city) {
      const { rows } = await db.query<{ slug: string; name_bg: string; name_en: string }>(
        `select slug, name_bg, name_en from cuisines order by name_en`,
      );
      reply.header('cache-control', 'public, max-age=3600');
      return { items: rows.map((c) => ({ slug: c.slug, nameBg: c.name_bg, nameEn: c.name_en })) };
    }
    const city = await db.query<{ id: number }>(`select id from cities where slug = $1`, [q.city]);
    if (!city.rows[0]) throw notFound('City');
    // venueCount = how many venues GET /v1/venues?city=..&cuisine=.. would find.
    const { rows } = await db.query<{ slug: string; name_bg: string; name_en: string; venue_count: number }>(
      `select cu.slug, cu.name_bg, cu.name_en,
              (select count(*)::int from restaurant_cuisines rc join restaurants r on r.id = rc.restaurant_id
                where rc.cuisine_id = cu.id and r.city_id = $1 and r.status = 'active'
                  and venue_is_listed(r.verification_status)) as venue_count
         from cuisines cu
        order by cu.name_en`,
      [city.rows[0].id],
    );
    reply.header('cache-control', 'public, max-age=300');
    return {
      items: rows.map((c) => ({ slug: c.slug, nameBg: c.name_bg, nameEn: c.name_en, venueCount: c.venue_count })),
    };
  });
}
