import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { withTransaction, type Db } from '../db.js';
import type { RouteDeps } from '../deps.js';
import { isVenueOwner } from '../lib/claims.js';
import { decodeCursor, encodeCursor } from '../lib/cursor.js';
import { ApiError, forbidden, notFound, parse } from '../lib/errors.js';
import { deleteStoredPhotos, photoKeysOfReviews } from '../lib/photos.js';
import { REVIEW_SELECT, serializeReview, serializeReviews, type ReviewRow } from '../lib/serialize.js';
import { checkLocationVisit, markVisitVerified } from '../lib/visits.js';
import { requireAuth } from '../plugins/auth.js';

export const pageQuery = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const isTimeCursor = (v: unknown): v is { t: string; id: string } =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as { t: unknown }).t === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test((v as { t: string }).t) &&
  typeof (v as { id: unknown }).id === 'string' &&
  z.uuid().safeParse((v as { id: string }).id).success;

/** Today's date in Bulgaria, as YYYY-MM-DD. */
function todayInSofia(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Sofia' }).format(new Date());
}

const visitedOn = z.iso
  .date()
  .refine((d) => d <= todayInSofia(), { message: 'Visit date cannot be in the future' })
  .refine((d) => d >= '2000-01-01', { message: 'Visit date is too far in the past' });

const createBody = z.strictObject({
  rating: z.number().int().min(1).max(5),
  body: z.string().max(4000).default(''),
  visitedOn,
});

const updateBody = z
  .strictObject({
    rating: z.number().int().min(1).max(5).optional(),
    body: z.string().max(4000).optional(),
    visitedOn: visitedOn.optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'Nothing to update' });

const reportBody = z.strictObject({
  reason: z.enum(['spam', 'fake', 'offensive', 'conflict_of_interest', 'other']),
  note: z.string().max(1000).optional(),
});

// Where the phone is now. Used for one distance check, never stored or logged.
const visitLocationBody = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyM: z.number().min(0).optional(),
});

const venueParams = z.object({ venueId: z.uuid() });
const reviewParams = z.object({ reviewId: z.uuid() });

async function loadReview(db: Db, id: string) {
  const { rows } = await db.query<ReviewRow>(
    `select ${REVIEW_SELECT} from reviews rv join profiles p on p.id = rv.profile_id where rv.id = $1`,
    [id],
  );
  return rows[0];
}

export async function assertVenueExists(db: Db, venueId: string) {
  const { rowCount } = await db.query(`select 1 from restaurants where id = $1 and status <> 'hidden' and venue_is_listed(verification_status)`, [venueId]);
  if (!rowCount) throw notFound('Venue');
}

export function reviewRoutes(app: FastifyInstance, { db, storage, photoUrls }: RouteDeps) {
  app.get('/v1/venues/:venueId/reviews', async (req) => {
    const { venueId } = parse(venueParams, req.params);
    const q = parse(pageQuery, req.query);
    const cursor = decodeCursor(q.cursor, isTimeCursor);
    await assertVenueExists(db, venueId);
    const { rows } = await db.query<ReviewRow>(
      `select ${REVIEW_SELECT}
         from reviews rv join profiles p on p.id = rv.profile_id
        where rv.restaurant_id = $1 and rv.status = 'published'
          and ($2::timestamptz is null or (rv.created_at, rv.id) < ($2::timestamptz, $3::uuid))
        order by rv.created_at desc, rv.id desc
        limit $4`,
      [venueId, cursor?.t ?? null, cursor?.id ?? null, q.limit + 1],
    );
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    return {
      items: await serializeReviews(db, page, photoUrls),
      nextCursor: rows.length > q.limit && last ? encodeCursor({ t: last.cursor_t, id: last.id }) : null,
    };
  });

  app.post(
    '/v1/venues/:venueId/reviews',
    { config: { rateLimit: { max: 20, timeWindow: '1 hour' } } },
    async (req, reply) => {
      const auth = requireAuth(req);
      const { venueId } = parse(venueParams, req.params);
      const body = parse(createBody, req.body);
      await assertVenueExists(db, venueId);

      if (await isVenueOwner(db, venueId, auth.profileId)) {
        throw new ApiError(422, 'owner_cannot_review', 'Owners cannot review their own venue');
      }

      const { rows } = await db.query<{ display_name: string | null }>(
        `select display_name from profiles where id = $1`,
        [auth.profileId],
      );
      if (!rows[0]?.display_name) {
        throw new ApiError(422, 'display_name_required', 'Set a display name before writing a review');
      }

      // A review hidden by moderation and then deleted can't come back as a new one.
      const moderation = await db.query<{ action: string }>(
        `select action from moderation_actions
          where profile_id = $1 and restaurant_id = $2
          order by created_at desc, id desc limit 1`,
        [auth.profileId, venueId],
      );
      if (moderation.rows[0]?.action === 'hide') {
        throw new ApiError(422, 'review_hidden', 'Your review of this venue was hidden by moderation');
      }

      // is_verified_visit is never taken from the client.
      const inserted = await db.query<{ id: string }>(
        `insert into reviews (restaurant_id, profile_id, rating, body, visited_on)
         values ($1, $2, $3, $4, $5)
         on conflict (restaurant_id, profile_id) do nothing
         returning id`,
        [venueId, auth.profileId, body.rating, body.body, body.visitedOn],
      );
      if (!inserted.rows[0]) {
        throw new ApiError(409, 'review_exists', 'You have already reviewed this venue; edit your review instead');
      }
      return reply.code(201).send(serializeReview((await loadReview(db, inserted.rows[0].id))!, []));
    },
  );

  app.patch('/v1/reviews/:reviewId', async (req) => {
    const auth = requireAuth(req);
    const { reviewId } = parse(reviewParams, req.params);
    const body = parse(updateBody, req.body);
    const existing = await loadReview(db, reviewId);
    if (!existing) throw notFound('Review');
    if (existing.author_id !== auth.profileId) throw forbidden();
    // A verified visit was checked for the visit date at that time, so a new
    // date clears it; changing the rating or text keeps it.
    await db.query(
      `update reviews set
         rating = coalesce($2, rating),
         body = coalesce($3, body),
         visited_on = coalesce($4::date, visited_on),
         is_verified_visit = case when $4::date <> visited_on then false else is_verified_visit end,
         visit_verified_at = case when $4::date <> visited_on then null else visit_verified_at end,
         visit_verification_method = case when $4::date <> visited_on then null else visit_verification_method end
       where id = $1`,
      [reviewId, body.rating ?? null, body.body ?? null, body.visitedOn ?? null],
    );
    return (await serializeReviews(db, [(await loadReview(db, reviewId))!], photoUrls))[0];
  });

  app.delete('/v1/reviews/:reviewId', async (req, reply) => {
    const auth = requireAuth(req);
    const { reviewId } = parse(reviewParams, req.params);
    const existing = await loadReview(db, reviewId);
    if (!existing) throw notFound('Review');
    if (existing.author_id !== auth.profileId) throw forbidden();
    const keys = await withTransaction(db, async (tx) => {
      // Uploads lock the review row too, so no photo slips in between.
      await tx.query(`select 1 from reviews where id = $1 for update`, [reviewId]);
      const photoKeys = await photoKeysOfReviews(tx, `rv.id = $1`, [reviewId]);
      await tx.query(`delete from reviews where id = $1`, [reviewId]);
      return photoKeys;
    });
    await deleteStoredPhotos(storage, keys, req.log);
    return reply.code(204).send();
  });

  app.post(
    '/v1/reviews/:reviewId/visit-verification',
    { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } },
    async (req) => {
      const auth = requireAuth(req);
      const { reviewId } = parse(reviewParams, req.params);
      const body = parse(visitLocationBody, req.body);
      await withTransaction(db, async (tx) => {
        // Locked so an edit of the visit date can't slip in between the checks and the update.
        const { rows } = await tx.query<{
          profile_id: string;
          status: string;
          is_verified_visit: boolean;
          too_old: boolean;
        }>(
          `select profile_id, status, is_verified_visit,
                  (now() at time zone 'Europe/Sofia')::date - visited_on
                    > (select value from app_settings where key = 'verified_visit_max_age_days') as too_old
             from reviews where id = $1 for update`,
          [reviewId],
        );
        const review = rows[0];
        if (!review) throw notFound('Review');
        if (review.profile_id !== auth.profileId) throw forbidden();
        if (review.status !== 'published') {
          throw new ApiError(422, 'review_hidden', 'Your review of this venue was hidden by moderation');
        }
        if (review.is_verified_visit) return;
        if (review.too_old) {
          throw new ApiError(422, 'visit_too_old', 'A visit can only be confirmed on the day or the day after');
        }
        await checkLocationVisit(tx, reviewId, body);
        await markVisitVerified(tx, reviewId, 'location');
      });
      return (await serializeReviews(db, [(await loadReview(db, reviewId))!], photoUrls))[0];
    },
  );

  app.post(
    '/v1/reviews/:reviewId/reports',
    { config: { rateLimit: { max: 30, timeWindow: '1 hour' } } },
    async (req, reply) => {
      const auth = requireAuth(req);
      const { reviewId } = parse(reviewParams, req.params);
      const body = parse(reportBody, req.body);
      const { rows } = await db.query<{ profile_id: string }>(
        `select profile_id from reviews where id = $1 and status = 'published'`,
        [reviewId],
      );
      if (!rows[0]) throw notFound('Review');
      if (rows[0].profile_id === auth.profileId) {
        throw new ApiError(422, 'cannot_report_own_review', 'You cannot report your own review');
      }
      const inserted = await db.query<{ id: string; reason: string; status: string; created_at: Date }>(
        `insert into reports (review_id, reporter_id, reason, note)
         values ($1, $2, $3, $4)
         on conflict (review_id, reporter_id) do nothing
         returning id, reason, status, created_at`,
        [reviewId, auth.profileId, body.reason, body.note ?? null],
      );
      const report = inserted.rows[0];
      if (!report) throw new ApiError(409, 'already_reported', 'You have already reported this review');
      return reply.code(201).send({
        id: report.id,
        reviewId,
        reason: report.reason,
        status: report.status,
        createdAt: report.created_at.toISOString(),
      });
    },
  );
}
