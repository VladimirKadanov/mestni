import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { withTransaction } from '../db.js';
import type { RouteDeps } from '../deps.js';
import { decodeCursor, encodeCursor } from '../lib/cursor.js';
import { revokeAppleTokens } from '../lib/identity.js';
import type { Mailer } from '../lib/email.js';
import { notFound, parse } from '../lib/errors.js';
import { proofKeysOfClaims } from '../lib/claims.js';
import { deleteStoredFiles, deleteStoredPhotos, photoKeysOfReviews } from '../lib/photos.js';
import {
  PROFILE_COLUMNS,
  REVIEW_SELECT,
  serializeMe,
  serializeReviews,
  type ProfileRow,
  type ReviewRow,
} from '../lib/serialize.js';
import { cancelAbandonedSubscriptions } from '../lib/billing.js';
import { declineUnanswerable, notifyVenue, RESERVATION_FROM, RESERVATION_SELECT, type ReservationRow } from '../lib/reservations.js';
import { requireAuth } from '../plugins/auth.js';
import { isTimeCursor, pageQuery } from './reviews.js';

/** One line with something to see: it stands beside reviews and in our emails. */
export const displayName = z
  .string()
  .trim()
  .min(1)
  .max(50)
  .regex(/^[^\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]*$/u, { message: 'Must be one line' })
  .refine((v) => /[\p{L}\p{N}\p{P}\p{S}]/u.test(v.replace(/[\p{Default_Ignorable_Code_Point}\u2800]/gu, '')), {
    message: 'Must have a visible character',
  });

const patchBody = z
  .strictObject({
    displayName: displayName.optional(),
    // https only: this URL is shown to everyone who reads the user's reviews.
    avatarUrl: z.url({ protocol: /^https$/ }).max(2048).nullable().optional(),
    locale: z.enum(['bg', 'en']).optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'Nothing to update' });

export function meRoutes(app: FastifyInstance, deps: RouteDeps & { mailer: Mailer }) {
  const { db, cfg, storage, photoUrls, identity, mailer, stripe } = deps;
  app.get('/v1/me', async (req) => {
    const auth = requireAuth(req);
    const { rows } = await db.query<ProfileRow>(`select ${PROFILE_COLUMNS} from profiles where id = $1`, [
      auth.profileId,
    ]);
    if (!rows[0]) throw notFound('Profile');
    return serializeMe(rows[0]);
  });

  app.patch('/v1/me', async (req) => {
    const auth = requireAuth(req);
    const body = parse(patchBody, req.body);
    // Only these three columns are client-writable.
    const { rows } = await db.query<ProfileRow>(
      `update profiles set
         display_name = case when $2 then $3 else display_name end,
         avatar_url   = case when $4 then $5 else avatar_url end,
         locale       = coalesce($6, locale)
       where id = $1
       returning ${PROFILE_COLUMNS}`,
      [
        auth.profileId,
        body.displayName !== undefined,
        body.displayName ?? null,
        body.avatarUrl !== undefined,
        body.avatarUrl ?? null,
        body.locale ?? null,
      ],
    );
    if (!rows[0]) throw notFound('Profile');
    return serializeMe(rows[0]);
  });

  app.delete('/v1/me', async (req, reply) => {
    const auth = requireAuth(req);
    // Cascades to sessions, reviews (and their photos and reports), reports,
    // lists, venue claims (and their proofs), ownerships (is_claimed is
    // recomputed by a trigger), review replies and reservations.
    // Sign-in codes (with IP addresses) are keyed by email, so delete them too.
    const { photoKeys, proofKeys, appleTokens, openReservations, ownedVenueIds } = await withTransaction(db, async (tx) => {
      // Lock the reviews and claims so no photo or proof is added between
      // reading the keys and the delete (uploads lock those rows too).
      await tx.query(`select 1 from reviews where profile_id = $1 for update`, [auth.profileId]);
      await tx.query(`select 1 from venue_claims where profile_id = $1 for update`, [auth.profileId]);
      const keys = await photoKeysOfReviews(tx, `rv.profile_id = $1`, [auth.profileId]);
      const proofs = await proofKeysOfClaims(tx, `c.profile_id = $1`, [auth.profileId]);
      await tx.query(
        `delete from auth_email_codes where email = (select email from profiles where id = $1)`,
        [auth.profileId],
      );
      const apple = await tx.query<{ subject: string; refresh_token: Buffer; client_id: string }>(
        `select subject, t.refresh_token, t.client_id from auth_identities i join apple_refresh_tokens t using (provider, subject)
          where i.profile_id = $1`,
        [auth.profileId],
      );
      const owned = await tx.query<{ restaurant_id: string }>(
        `select restaurant_id from venue_owners where profile_id = $1`,
        [auth.profileId],
      );
      const open = await tx.query<ReservationRow>(
        `select ${RESERVATION_SELECT} from ${RESERVATION_FROM}
          where rs.profile_id = $1 and rs.status in ('pending', 'confirmed') and rs.starts_at > now()`,
        [auth.profileId],
      );
      await tx.query(`delete from profiles where id = $1`, [auth.profileId]);
      return { photoKeys: keys, proofKeys: proofs, appleTokens: apple.rows, openReservations: open.rows, ownedVenueIds: owned.rows.map((r) => r.restaurant_id) };
    });
    // The stored files go after the commit; failures are logged for clean-up by hand.
    await deleteStoredPhotos(storage, photoKeys, req.log);
    await deleteStoredFiles(storage, proofKeys, req.log);
    // Venues must not keep a table for someone who is gone.
    for (const r of openReservations) await notifyVenue(db, mailer, req.log, 'cancelled', r);
    await declineUnanswerable(db, mailer, req.log, ownedVenueIds);
    await cancelAbandonedSubscriptions(db, stripe, req.log);
    // Apple requires revoking the app's access; best effort, the account is gone either way.
    await revokeAppleTokens(cfg, identity, appleTokens, req.log);
    return reply.code(204).send();
  });

  app.get('/v1/me/reviews', async (req) => {
    const auth = requireAuth(req);
    const q = parse(pageQuery, req.query);
    const cursor = decodeCursor(q.cursor, isTimeCursor);
    const { rows } = await db.query<
      ReviewRow & { venue_name: string; venue_name_latin: string | null; venue_city_slug: string }
    >(
      `select ${REVIEW_SELECT},
              r.name as venue_name, r.name_latin as venue_name_latin, c.slug as venue_city_slug
         from reviews rv
         join profiles p on p.id = rv.profile_id
         join restaurants r on r.id = rv.restaurant_id
         join cities c on c.id = r.city_id
        where rv.profile_id = $1
          and ($2::timestamptz is null or (rv.created_at, rv.id) < ($2::timestamptz, $3::uuid))
        order by rv.created_at desc, rv.id desc
        limit $4`,
      [auth.profileId, cursor?.t ?? null, cursor?.id ?? null, q.limit + 1],
    );
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    const reviews = await serializeReviews(db, page, photoUrls);
    return {
      items: page.map((r, i) => ({
        ...reviews[i]!,
        venue: { id: r.restaurant_id, name: r.venue_name, nameLatin: r.venue_name_latin, citySlug: r.venue_city_slug },
      })),
      nextCursor: rows.length > q.limit && last ? encodeCursor({ t: last.cursor_t, id: last.id }) : null,
    };
  });
}
