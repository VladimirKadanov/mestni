import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { RouteDeps } from '../deps.js';
import { notFound, parse } from '../lib/errors.js';
import { VENUE_SELECT, serializeVenueSummary, type VenueRow } from '../lib/serialize.js';

const rankingQuery = z.object({
  city: z.string().min(1).max(50),
  cuisine: z.string().min(1).max(50).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export function rankingRoutes(app: FastifyInstance, { db, photoUrls }: RouteDeps) {
  // Top venues of a city (optionally one cuisine) by ranking score. Only
  // venues whose score is shown (enough reviews) are ranked. See docs/score.md.
  app.get('/v1/rankings', async (req) => {
    const q = parse(rankingQuery, req.query);
    const city = await db.query<{ id: number }>(`select id from cities where slug = $1`, [q.city]);
    if (!city.rows[0]) throw notFound('City');
    let cuisineId: number | null = null;
    if (q.cuisine) {
      const cuisine = await db.query<{ id: number }>(`select id from cuisines where slug = $1`, [q.cuisine]);
      if (!cuisine.rows[0]) throw notFound('Cuisine');
      cuisineId = cuisine.rows[0].id;
    }
    const { rows } = await db.query<VenueRow>(
      `select ${VENUE_SELECT}
         from restaurants_with_scores r
         join cities c on c.id = r.city_id
        where r.city_id = $1 and r.status = 'active' and venue_is_listed(r.verification_status)
          and r.score is not null
          and ($2::smallint is null or exists (
                select 1 from restaurant_cuisines rc where rc.restaurant_id = r.id and rc.cuisine_id = $2))
        order by r.ranking_score desc, r.score desc, r.review_count desc, r.id
        limit $3`,
      [city.rows[0].id, cuisineId, q.limit],
    );
    return { items: rows.map((v, i) => ({ rank: i + 1, ...serializeVenueSummary(v, photoUrls) })) };
  });
}
