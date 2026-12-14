import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { withTransaction } from '../db.js';
import type { RouteDeps } from '../deps.js';
import { isVenueOwner } from '../lib/claims.js';
import { forbidden, notFound, parse } from '../lib/errors.js';
import { serializeReply } from '../lib/serialize.js';
import { isAdmin, requireAuth } from '../plugins/auth.js';
import { phoneSchema } from './claims.js';
import { loadVenueDetail } from './venues.js';

// What a confirmed owner can do: edit the venue's details and reply publicly
// to its reviews. Replies are shown as the venue's, never with the owner's name.

const venueParams = z.object({ venueId: z.uuid() });
const reviewParams = z.object({ reviewId: z.uuid() });

const httpUrl = z.url({ protocol: /^https?$/ }).max(2048);

const patchBody = z
  .strictObject({
    phone: phoneSchema.nullable().optional(),
    website: httpUrl.nullable().optional(),
    openingHours: z.string().trim().min(1).max(255).nullable().optional(),
    priceLevel: z.number().int().min(1).max(4).nullable().optional(),
    // https only, like avatars: the app opens it for everyone.
    menuUrl: z.url({ protocol: /^https$/ }).max(2048).nullable().optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'Nothing to update' });

/** API field -> restaurants column. */
const COLUMNS = {
  phone: 'phone',
  website: 'website',
  openingHours: 'opening_hours',
  priceLevel: 'price_level',
  menuUrl: 'menu_url',
} as const;
type Field = keyof typeof COLUMNS;

const replyBody = z.strictObject({ body: z.string().trim().min(1).max(2000) });

export function ownerRoutes(app: FastifyInstance, { db, photoUrls }: RouteDeps) {
  app.patch(
    '/v1/venues/:venueId',
    { config: { rateLimit: { max: 60, timeWindow: '1 hour' } } },
    async (req) => {
      const auth = requireAuth(req);
      const { venueId } = parse(venueParams, req.params);
      const body = parse(patchBody, req.body);
      const visible = await db.query(
        `select 1 from restaurants where id = $1 and status <> 'hidden' and venue_is_listed(verification_status)`,
        [venueId],
      );
      if (!visible.rowCount) throw notFound('Venue');
      if (!(await isVenueOwner(db, venueId, auth.profileId)) && !(await isAdmin(db, auth.profileId))) {
        throw forbidden();
      }

      await withTransaction(db, async (tx) => {
        const { rows } = await tx.query<Record<string, unknown>>(
          `select ${Object.values(COLUMNS).join(', ')} from restaurants where id = $1 for no key update`,
          [venueId],
        );
        const before = rows[0]!;
        const changed: Partial<Record<Field, { old: unknown; new: unknown }>> = {};
        for (const field of Object.keys(COLUMNS) as Field[]) {
          const value = body[field];
          if (value === undefined) continue;
          const old = before[COLUMNS[field]] ?? null;
          if (old !== value) changed[field] = { old, new: value };
        }
        const fields = Object.keys(changed) as Field[];
        if (fields.length === 0) return;
        // osm_sync = false: OSM re-imports leave this venue's details alone from now on.
        await tx.query(
          `update restaurants set ${fields.map((f, i) => `${COLUMNS[f]} = $${i + 2}`).join(', ')}, osm_sync = false
            where id = $1`,
          [venueId, ...fields.map((f) => changed[f]!.new)],
        );
        await tx.query(`insert into venue_edits (restaurant_id, profile_id, changed) values ($1, $2, $3)`, [
          venueId,
          auth.profileId,
          JSON.stringify(changed),
        ]);
      });
      return (await loadVenueDetail(db, venueId, auth.profileId, photoUrls))!;
    },
  );

  app.put(
    '/v1/reviews/:reviewId/reply',
    { config: { rateLimit: { max: 60, timeWindow: '1 hour' } } },
    async (req) => {
      const auth = requireAuth(req);
      const { reviewId } = parse(reviewParams, req.params);
      const { body } = parse(replyBody, req.body);
      const { rows } = await db.query<{ restaurant_id: string }>(
        `select restaurant_id from reviews where id = $1 and status = 'published'`,
        [reviewId],
      );
      if (!rows[0]) throw notFound('Review');
      if (!(await isVenueOwner(db, rows[0].restaurant_id, auth.profileId))) throw forbidden();
      const saved = await db.query<{ body: string; created_at: Date; updated_at: Date }>(
        `insert into review_replies (review_id, profile_id, body) values ($1, $2, $3)
         on conflict (review_id) do update set body = excluded.body, profile_id = excluded.profile_id
         returning body, created_at, updated_at`,
        [reviewId, auth.profileId, body],
      );
      return serializeReply(saved.rows[0]!);
    },
  );

  app.delete(
    '/v1/reviews/:reviewId/reply',
    { config: { rateLimit: { max: 60, timeWindow: '1 hour' } } },
    async (req, reply) => {
      const auth = requireAuth(req);
      const { reviewId } = parse(reviewParams, req.params);
      const { rows } = await db.query<{ restaurant_id: string }>(
        `select rv.restaurant_id from review_replies rr join reviews rv on rv.id = rr.review_id where rr.review_id = $1`,
        [reviewId],
      );
      if (!rows[0]) throw notFound('Reply');
      if (!(await isVenueOwner(db, rows[0].restaurant_id, auth.profileId)) && !(await isAdmin(db, auth.profileId))) {
        throw forbidden();
      }
      await db.query(`delete from review_replies where review_id = $1`, [reviewId]);
      return reply.code(204).send();
    },
  );
}
