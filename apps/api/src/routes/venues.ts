import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db.js';
import { decodeCursor, encodeCursor } from '../lib/cursor.js';
import { notFound, parse } from '../lib/errors.js';
import {
  REVIEW_SELECT,
  VENUE_SELECT,
  serializeReview,
  serializeVenueSummary,
  type ReviewRow,
  type VenueRow,
} from '../lib/serialize.js';

const searchQuery = z
  .object({
    q: z.string().trim().min(1).max(100).optional(),
    city: z.string().max(50).optional(),
    cuisine: z.string().max(50).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    radiusM: z.coerce.number().int().min(100).max(50_000).default(3000),
    sort: z.enum(['relevance', 'top', 'distance', 'reviews', 'newest']).optional(),
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), {
    message: 'lat and lng must be sent together',
    path: ['lat'],
  })
  .refine((v) => v.sort !== 'distance' || v.lat !== undefined, {
    message: 'sort=distance needs lat and lng',
    path: ['sort'],
  })
  .refine((v) => v.sort !== 'relevance' || v.q !== undefined, {
    message: 'sort=relevance needs q',
    path: ['sort'],
  });

const isOffsetCursor = (v: unknown): v is { o: number } =>
  typeof v === 'object' && v !== null && Number.isInteger((v as { o: unknown }).o) && (v as { o: number }).o >= 0;

const venueParams = z.object({ venueId: z.uuid() });

export function venueRoutes(app: FastifyInstance, { db }: { db: Db }) {
  app.get('/v1/venues', async (req) => {
    const q = parse(searchQuery, req.query);
    const offset = decodeCursor(q.cursor, isOffsetCursor)?.o ?? 0;

    const params: unknown[] = [];
    const p = (v: unknown) => {
      params.push(v);
      return `$${params.length}`;
    };
    const where = [`r.status = 'active'`, `venue_is_listed(r.verification_status)`];
    const extraSelect: string[] = [];

    if (q.city) where.push(`c.slug = ${p(q.city)}`);
    if (q.cuisine) {
      where.push(`exists (select 1 from restaurant_cuisines rc join cuisines cu on cu.id = rc.cuisine_id
                          where rc.restaurant_id = r.id and cu.slug = ${p(q.cuisine)})`);
    }
    let keyParam: string | null = null;
    if (q.q) {
      keyParam = `search_key(${p(q.q)})`;
      // Substring match, or a fuzzy word match for typos. An empty key (only
      // punctuation was typed) matches everything.
      where.push(`(${keyParam} = '' or r.search_text like '%' || ${keyParam} || '%' or ${keyParam} <% r.search_text)`);
    }
    let point: string | null = null;
    if (q.lat !== undefined && q.lng !== undefined) {
      point = `st_makepoint(${p(q.lng)}, ${p(q.lat)})::geography`;
      extraSelect.push(`st_distance(r.location, ${point}) as distance_m`);
      where.push(`st_dwithin(r.location, ${point}, ${p(q.radiusM)})`);
    }

    const sort = q.sort ?? (q.q ? 'relevance' : point ? 'distance' : 'top');
    const orderBy = {
      relevance: `(r.search_text like ${keyParam} || '%') desc, word_similarity(${keyParam}, r.search_text) desc, r.ranking_score desc`,
      top: `r.ranking_score desc, r.review_count desc`,
      distance: `distance_m asc`,
      reviews: `r.review_count desc, r.ranking_score desc`,
      newest: `r.created_at desc`,
    }[sort];

    const { rows } = await db.query<VenueRow>(
      `select ${VENUE_SELECT}${extraSelect.map((s) => `, ${s}`).join('')}
         from restaurants_with_scores r
         join cities c on c.id = r.city_id
        where ${where.join(' and ')}
        order by ${orderBy}, r.id
        limit ${p(q.limit + 1)} offset ${p(offset)}`,
      params,
    );
    return {
      items: rows.slice(0, q.limit).map(serializeVenueSummary),
      nextCursor: rows.length > q.limit ? encodeCursor({ o: offset + q.limit }) : null,
    };
  });

  app.get('/v1/venues/:venueId', async (req) => {
    const { venueId } = parse(venueParams, req.params);
    const { rows } = await db.query<
      VenueRow & { phone: string | null; website: string | null; opening_hours: string | null; is_claimed: boolean; status: 'active' | 'closed' }
    >(
      `select ${VENUE_SELECT}, r.phone, r.website, r.opening_hours, r.is_claimed, r.status
         from restaurants_with_scores r
         join cities c on c.id = r.city_id
        where r.id = $1 and r.status <> 'hidden' and venue_is_listed(r.verification_status)`,
      [venueId],
    );
    const v = rows[0];
    if (!v) throw notFound('Venue');

    let myReview = null;
    if (req.auth) {
      const mine = await db.query<ReviewRow>(
        `select ${REVIEW_SELECT} from reviews rv join profiles p on p.id = rv.profile_id
          where rv.restaurant_id = $1 and rv.profile_id = $2`,
        [venueId, req.auth.profileId],
      );
      if (mine.rows[0]) myReview = serializeReview(mine.rows[0]);
    }

    return {
      ...serializeVenueSummary(v),
      phone: v.phone,
      website: v.website,
      openingHours: v.opening_hours,
      isClaimed: v.is_claimed,
      status: v.status,
      myReview,
    };
  });
}
