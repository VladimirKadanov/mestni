import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db.js';
import type { RouteDeps } from '../deps.js';
import { isVenueOwner } from '../lib/claims.js';
import { decodeCursor, encodeCursor } from '../lib/cursor.js';
import { notFound, parse } from '../lib/errors.js';
import {
  REVIEW_SELECT,
  VENUE_SELECT,
  serializeReviews,
  serializeVenueSummary,
  type PhotoUrls,
  type ReviewRow,
  type VenueRow,
} from '../lib/serialize.js';
import { LIST_ORDER } from './lists.js';
import { loadPublicOffers } from './offers.js';
import { loadBookable } from './reservations.js';
import { loadOwnerPhotos } from './venue-photos.js';

/** Largest map viewport, in degrees each way (Bulgaria is about 7 x 3). */
export const MAX_BBOX_SPAN_DEG = 10;
const MAX_LIMIT = 50;
const MAX_LIMIT_BBOX = 200;

/** `west,south,east,north` in degrees (WGS 84). Boxes across the antimeridian are not supported. */
const bboxParam = z.string().transform((s, ctx) => {
  const parts = s.split(',').map((x) => x.trim());
  const nums = parts.map(Number);
  if (parts.length !== 4 || parts.some((x) => x === '') || nums.some((n) => !Number.isFinite(n))) {
    ctx.addIssue({ code: 'custom', message: 'bbox must be west,south,east,north in degrees' });
    return z.NEVER;
  }
  const [west, south, east, north] = nums as [number, number, number, number];
  if ([west, east].some((x) => x < -180 || x > 180) || [south, north].some((y) => y < -90 || y > 90)) {
    ctx.addIssue({ code: 'custom', message: 'bbox is outside -180..180 / -90..90' });
  } else if (west >= east || south >= north) {
    ctx.addIssue({ code: 'custom', message: 'bbox needs west < east and south < north' });
  } else if (east - west > MAX_BBOX_SPAN_DEG || north - south > MAX_BBOX_SPAN_DEG) {
    ctx.addIssue({ code: 'custom', message: `bbox can span at most ${MAX_BBOX_SPAN_DEG} degrees each way` });
  }
  return { west, south, east, north };
});

const searchQuery = z
  .object({
    q: z.string().trim().min(1).max(100).optional(),
    city: z.string().max(50).optional(),
    cuisine: z.string().max(50).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    radiusM: z.coerce.number().int().min(100).max(50_000).default(3000),
    bbox: bboxParam.optional(),
    sort: z.enum(['relevance', 'top', 'distance', 'reviews', 'newest']).optional(),
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(MAX_LIMIT_BBOX).default(20),
  })
  .refine((v) => v.bbox !== undefined || v.limit <= MAX_LIMIT, {
    message: `limit can be at most ${MAX_LIMIT} (${MAX_LIMIT_BBOX} with bbox)`,
    path: ['limit'],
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

export const isOffsetCursor = (v: unknown): v is { o: number } =>
  typeof v === 'object' && v !== null && Number.isInteger((v as { o: unknown }).o) && (v as { o: number }).o >= 0;

const venueParams = z.object({ venueId: z.uuid() });

export function venueRoutes(app: FastifyInstance, { db, photoUrls }: RouteDeps) {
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
    if (q.bbox) {
      // Planar lat/lng box (what a map shows), on the geometry index from 0003.
      const { west, south, east, north } = q.bbox;
      where.push(`r.location::geometry && st_makeenvelope(${p(west)}, ${p(south)}, ${p(east)}, ${p(north)}, 4326)`);
    }
    let point: string | null = null;
    if (q.lat !== undefined && q.lng !== undefined) {
      point = `st_makepoint(${p(q.lng)}, ${p(q.lat)})::geography`;
      extraSelect.push(`st_distance(r.location, ${point}) as distance_m`);
      // With a bbox the box is the area; the point only adds distanceM.
      if (!q.bbox) where.push(`st_dwithin(r.location, ${point}, ${p(q.radiusM)})`);
    }

    const sort = q.sort ?? (q.q ? 'relevance' : point && !q.bbox ? 'distance' : 'top');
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
      items: rows.slice(0, q.limit).map((v) => serializeVenueSummary(v, photoUrls)),
      nextCursor: rows.length > q.limit ? encodeCursor({ o: offset + q.limit }) : null,
    };
  });

  app.get('/v1/venues/:venueId', async (req) => {
    const { venueId } = parse(venueParams, req.params);
    const venue = await loadVenueDetail(db, venueId, req.auth?.profileId ?? null, photoUrls);
    if (!venue) throw notFound('Venue');
    return venue;
  });
}

/** The venue page (GET /v1/venues/{id}) as `viewerId` sees it; undefined if not shown. */
export async function loadVenueDetail(db: Db, venueId: string, viewerId: string | null, photoUrls: PhotoUrls) {
  const { rows } = await db.query<
    VenueRow & {
      phone: string | null;
      website: string | null;
      opening_hours: string | null;
      menu_url: string | null;
      status: 'active' | 'closed';
      photo_count: number;
    }
  >(
    `select ${VENUE_SELECT}, r.phone, r.website, r.opening_hours, r.status,
            (select m.menu_url from restaurants m where m.id = r.id) as menu_url,
            (select count(*)::int from review_photos ph join reviews prv on prv.id = ph.review_id
              where prv.restaurant_id = r.id and prv.status = 'published') as photo_count
       from restaurants_with_scores r
       join cities c on c.id = r.city_id
      where r.id = $1 and r.status <> 'hidden' and venue_is_listed(r.verification_status)`,
    [venueId],
  );
  const v = rows[0];
  if (!v) return undefined;

  const [ownerPhotos, offers, reservations] = await Promise.all([
    loadOwnerPhotos(db, venueId, photoUrls),
    loadPublicOffers(db, venueId),
    loadBookable(db, venueId),
  ]);
  let myReview = null;
  let myListIds: string[] | undefined;
  let isOwner = false;
  if (viewerId) {
    const [mine, lists, owner] = await Promise.all([
      db.query<ReviewRow>(
        `select ${REVIEW_SELECT} from reviews rv join profiles p on p.id = rv.profile_id
          where rv.restaurant_id = $1 and rv.profile_id = $2`,
        [venueId, viewerId],
      ),
      db.query<{ id: string }>(
        `select l.id from lists l join list_items li on li.list_id = l.id
          where l.profile_id = $1 and li.restaurant_id = $2
          order by ${LIST_ORDER}`,
        [viewerId, venueId],
      ),
      isVenueOwner(db, venueId, viewerId),
    ]);
    if (mine.rows[0]) myReview = (await serializeReviews(db, mine.rows, photoUrls))[0];
    myListIds = lists.rows.map((l) => l.id);
    isOwner = owner;
  }

  return {
    ...serializeVenueSummary(v, photoUrls),
    phone: v.phone,
    website: v.website,
    openingHours: v.opening_hours,
    menuUrl: v.menu_url,
    status: v.status,
    photoCount: v.photo_count,
    ownerPhotos,
    offers,
    reservations,
    myReview,
    ...(myListIds ? { myListIds } : {}),
    viewer: { isOwner },
  };
}
