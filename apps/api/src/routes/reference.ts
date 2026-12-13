import type { FastifyInstance } from 'fastify';
import type { Db } from '../db.js';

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

  app.get('/v1/cuisines', async (_req, reply) => {
    const { rows } = await db.query<{ slug: string; name_bg: string; name_en: string }>(
      `select slug, name_bg, name_en from cuisines order by name_en`,
    );
    reply.header('cache-control', 'public, max-age=3600');
    return { items: rows.map((c) => ({ slug: c.slug, nameBg: c.name_bg, nameEn: c.name_en })) };
  });
}
