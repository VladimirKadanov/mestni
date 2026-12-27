import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { withTransaction, type Queryable } from '../db.js';
import type { RouteDeps } from '../deps.js';
import { setting } from '../lib/claims.js';
import { ApiError, notFound, parse } from '../lib/errors.js';
import {
  deleteStoredPhotos,
  processPhoto,
  readImageUpload,
  storageUnavailable,
  variantKey,
  type PhotoVariant,
} from '../lib/photos.js';
import { requireVenueManager } from '../lib/plans.js';
import { serializePhoto, type PhotoRow, type PhotoUrls } from '../lib/serialize.js';
import { requireAuth } from '../plugins/auth.js';

// Photos the venue's owner publishes (free), shown apart from guests' photos.
// Files are served by GET /v1/photos/{id}/{variant}, like review photos.

const venueParams = z.object({ venueId: z.uuid() });
const photoParams = z.object({ venueId: z.uuid(), photoId: z.uuid() });

export async function loadOwnerPhotos(db: Queryable, venueId: string, urls: PhotoUrls) {
  const { rows } = await db.query<PhotoRow>(
    `select id, width, height from venue_photos where restaurant_id = $1 order by created_at, id`,
    [venueId],
  );
  return rows.map((p) => serializePhoto(p, urls));
}

export function venuePhotoRoutes(app: FastifyInstance, { db, cfg, storage, photoUrls }: RouteDeps) {
  app.post(
    '/v1/venues/:venueId/owner-photos',
    { config: { rateLimit: { max: 60, timeWindow: '1 hour' } } },
    async (req, reply) => {
      const auth = requireAuth(req);
      const { venueId } = parse(venueParams, req.params);
      if (!storage) throw storageUnavailable();
      await requireVenueManager(db, venueId, auth.profileId);

      const max = await setting(db, 'max_owner_photos', 10);
      const assertRoom = async (q: Queryable) => {
        const { rows } = await q.query<{ n: number }>(
          `select count(*)::int as n from venue_photos where restaurant_id = $1`,
          [venueId],
        );
        if (rows[0]!.n >= max) throw new ApiError(422, 'photo_limit_reached', `A venue can have at most ${max} owner photos`);
      };
      // Checked before reading the upload, and again (locked) before saving it.
      await assertRoom(db);
      const variants = await processPhoto(await readImageUpload(req, cfg.PHOTO_MAX_BYTES));
      const photoId = randomUUID();
      const storageKey = `venues/${venueId}/${photoId}`;
      try {
        await Promise.all(
          (Object.keys(variants) as PhotoVariant[]).map((v) =>
            storage.put(variantKey(storageKey, v), variants[v].data, 'image/jpeg'),
          ),
        );
        const saved = await withTransaction(db, async (tx) => {
          await tx.query(`select 1 from restaurants where id = $1 for no key update`, [venueId]);
          await assertRoom(tx);
          const { rows } = await tx.query<PhotoRow>(
            `insert into venue_photos (id, restaurant_id, profile_id, storage_key, width, height)
             values ($1, $2, $3, $4, $5, $6) returning id, width, height`,
            [photoId, venueId, auth.profileId, storageKey, variants.large.width, variants.large.height],
          );
          return rows[0]!;
        });
        return reply.code(201).send(serializePhoto(saved, photoUrls));
      } catch (err) {
        await deleteStoredPhotos(storage, [storageKey], req.log);
        throw err;
      }
    },
  );

  app.delete('/v1/venues/:venueId/owner-photos/:photoId', async (req, reply) => {
    const auth = requireAuth(req);
    const { venueId, photoId } = parse(photoParams, req.params);
    await requireVenueManager(db, venueId, auth.profileId);
    const { rows } = await db.query<{ storage_key: string }>(
      `delete from venue_photos where id = $1 and restaurant_id = $2 returning storage_key`,
      [photoId, venueId],
    );
    if (!rows[0]) throw notFound('Photo');
    await deleteStoredPhotos(storage, [rows[0].storage_key], req.log);
    return reply.code(204).send();
  });
}
