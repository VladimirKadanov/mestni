import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { withTransaction } from '../db.js';
import type { RouteDeps } from '../deps.js';
import { decodeCursor, encodeCursor } from '../lib/cursor.js';
import { ApiError, forbidden, notFound, parse } from '../lib/errors.js';
import {
  deleteStoredPhotos,
  PHOTO_VARIANTS,
  processPhoto,
  variantKey,
  type PhotoVariant,
} from '../lib/photos.js';
import { serializePhoto, type PhotoRow } from '../lib/serialize.js';
import { requireAuth } from '../plugins/auth.js';
import { assertVenueExists, isTimeCursor, pageQuery } from './reviews.js';

const reviewParams = z.object({ reviewId: z.uuid() });
const photoParams = z.object({ photoId: z.uuid() });
const variantParams = z.object({
  photoId: z.uuid(),
  variant: z.enum(Object.keys(PHOTO_VARIANTS) as [PhotoVariant, ...PhotoVariant[]]),
});
const venueParams = z.object({ venueId: z.uuid() });

/** A photo is public while its review is published and its venue is listed. */
const PHOTO_IS_PUBLIC = `rv.status = 'published'
  and exists (select 1 from restaurants r where r.id = rv.restaurant_id
              and r.status <> 'hidden' and venue_is_listed(r.verification_status))`;

export function photoRoutes(app: FastifyInstance, { db, cfg, storage, photoUrls }: RouteDeps) {
  app.post(
    '/v1/reviews/:reviewId/photos',
    { config: { rateLimit: { max: 60, timeWindow: '1 hour' } } },
    async (req, reply) => {
      const auth = requireAuth(req);
      const { reviewId } = parse(reviewParams, req.params);
      if (!storage) {
        throw new ApiError(503, 'photo_storage_unavailable', 'Photo uploads are not available right now');
      }

      const review = await db.query<{ profile_id: string }>(`select profile_id from reviews where id = $1`, [
        reviewId,
      ]);
      if (!review.rows[0]) throw notFound('Review');
      if (review.rows[0].profile_id !== auth.profileId) throw forbidden();

      const maxPhotos = await photosPerReview(db);
      const countNow = async () =>
        (await db.query<{ n: number }>(`select count(*)::int as n from review_photos where review_id = $1`, [reviewId]))
          .rows[0]!.n;
      // Checked before reading the upload, and again (locked) before saving it.
      if ((await countNow()) >= maxPhotos) throw photoLimit(maxPhotos);

      if (!req.isMultipart()) {
        throw new ApiError(400, 'validation_error', 'Send the image as multipart/form-data in the field "file"');
      }
      let input: Buffer;
      try {
        const file = await req.file();
        if (!file || file.fieldname !== 'file') {
          throw new ApiError(400, 'validation_error', 'Send the image in the multipart field "file"', [
            { path: 'file', message: 'Required' },
          ]);
        }
        input = await file.toBuffer();
      } catch (err) {
        if (err instanceof ApiError) throw err;
        const code = (err as { code?: string }).code;
        if (code === 'FST_REQ_FILE_TOO_LARGE') {
          throw new ApiError(413, 'photo_too_large', `The image is larger than ${Math.floor(cfg.PHOTO_MAX_BYTES / 1024 / 1024)} MB`);
        }
        if (code === 'FST_FILES_LIMIT' || code === 'FST_PARTS_LIMIT' || code === 'FST_FIELDS_LIMIT') {
          throw new ApiError(400, 'validation_error', 'Send exactly one image per request, in the field "file"');
        }
        throw err;
      }

      const variants = await processPhoto(input);
      const photoId = randomUUID();
      const storageKey = `reviews/${reviewId}/${photoId}`;
      await Promise.all(
        (Object.keys(variants) as PhotoVariant[]).map((v) =>
          storage.put(variantKey(storageKey, v), variants[v].data, 'image/jpeg'),
        ),
      );

      let saved: PhotoRow | undefined;
      try {
        saved = await withTransaction(db, async (tx) => {
          // Same lock as review and account deletion, so the cap holds and
          // nothing is added to a review that is being deleted.
          const locked = await tx.query(`select 1 from reviews where id = $1 for update`, [reviewId]);
          if (!locked.rowCount) return undefined;
          const { rows } = await tx.query<{ n: number }>(
            `select count(*)::int as n from review_photos where review_id = $1`,
            [reviewId],
          );
          if (rows[0]!.n >= maxPhotos) throw photoLimit(maxPhotos);
          const inserted = await tx.query<PhotoRow>(
            `insert into review_photos (id, review_id, storage_key, width, height)
             values ($1, $2, $3, $4, $5)
             returning id, width, height`,
            [photoId, reviewId, storageKey, variants.large.width, variants.large.height],
          );
          return inserted.rows[0];
        });
      } catch (err) {
        await deleteStoredPhotos(storage, [storageKey], req.log);
        throw err;
      }
      if (!saved) {
        // The review was deleted while the image was processed.
        await deleteStoredPhotos(storage, [storageKey], req.log);
        throw notFound('Review');
      }
      return reply.code(201).send(serializePhoto(saved, photoUrls));
    },
  );

  app.get(
    '/v1/photos/:photoId/:variant',
    // A venue page loads many thumbnails at once.
    { config: { rateLimit: { max: 1200, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const { photoId, variant } = parse(variantParams, req.params);
      const { rows } = await db.query<{ storage_key: string }>(
        `select ph.storage_key from review_photos ph join reviews rv on rv.id = ph.review_id
          where ph.id = $1 and ${PHOTO_IS_PUBLIC}`,
        [photoId],
      );
      if (!rows[0] || !storage) throw notFound('Photo');
      const obj = await storage.get(variantKey(rows[0].storage_key, variant));
      if (!obj) throw notFound('Photo');
      reply
        .header('content-type', 'image/jpeg')
        .header('cache-control', 'public, max-age=31536000, immutable')
        .header('x-content-type-options', 'nosniff');
      if (obj.contentLength !== undefined) reply.header('content-length', obj.contentLength);
      return reply.send(obj.body);
    },
  );

  app.delete('/v1/photos/:photoId', async (req, reply) => {
    const auth = requireAuth(req);
    const { photoId } = parse(photoParams, req.params);
    const { rows } = await db.query<{ storage_key: string; profile_id: string }>(
      `select ph.storage_key, rv.profile_id from review_photos ph join reviews rv on rv.id = ph.review_id
        where ph.id = $1`,
      [photoId],
    );
    const photo = rows[0];
    if (!photo) throw notFound('Photo');
    if (photo.profile_id !== auth.profileId) throw forbidden();
    await db.query(`delete from review_photos where id = $1`, [photoId]);
    await deleteStoredPhotos(storage, [photo.storage_key], req.log);
    return reply.code(204).send();
  });

  app.get('/v1/venues/:venueId/photos', async (req) => {
    const { venueId } = parse(venueParams, req.params);
    const q = parse(pageQuery, req.query);
    const cursor = decodeCursor(q.cursor, isTimeCursor);
    await assertVenueExists(db, venueId);
    const { rows } = await db.query<
      PhotoRow & { review_id: string; author_id: string; author_display_name: string | null; created_at: Date; cursor_t: string }
    >(
      `select ph.id, ph.width, ph.height, ph.review_id, ph.created_at,
              to_char(ph.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as cursor_t,
              p.id as author_id, p.display_name as author_display_name
         from review_photos ph
         join reviews rv on rv.id = ph.review_id
         join profiles p on p.id = rv.profile_id
        where rv.restaurant_id = $1 and rv.status = 'published'
          and ($2::timestamptz is null or (ph.created_at, ph.id) < ($2::timestamptz, $3::uuid))
        order by ph.created_at desc, ph.id desc
        limit $4`,
      [venueId, cursor?.t ?? null, cursor?.id ?? null, q.limit + 1],
    );
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    return {
      items: page.map((r) => ({
        ...serializePhoto(r, photoUrls),
        reviewId: r.review_id,
        author: { id: r.author_id, displayName: r.author_display_name },
        createdAt: r.created_at.toISOString(),
      })),
      nextCursor: rows.length > q.limit && last ? encodeCursor({ t: last.cursor_t, id: last.id }) : null,
    };
  });
}

async function photosPerReview(db: RouteDeps['db']): Promise<number> {
  const { rows } = await db.query<{ value: number }>(
    `select value from app_settings where key = 'max_photos_per_review'`,
  );
  return rows[0]?.value ?? 6;
}

const photoLimit = (max: number) =>
  new ApiError(422, 'photo_limit_reached', `A review can have at most ${max} photos`);
