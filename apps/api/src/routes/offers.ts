import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { withTransaction, type Queryable } from '../db.js';
import type { RouteDeps } from '../deps.js';
import { setting } from '../lib/claims.js';
import { decodeCursor, encodeCursor } from '../lib/cursor.js';
import { daysBetween, todayInSofia } from '../lib/dates.js';
import type { Mailer } from '../lib/email.js';
import { ApiError, notFound, parse } from '../lib/errors.js';
import { offerHiddenNotice, offerRestoredNotice, requirePlan, requireVenueManager, sendNotices, venueOwners } from '../lib/plans.js';
import { VENUE_SELECT, serializeVenueSummary, type VenueRow } from '../lib/serialize.js';
import { requireAdmin, requireAuth } from '../plugins/auth.js';
import { isOffsetCursor } from './venues.js';

// Offers (paid) and the highlighted position (paid). Both are advertising:
// they come from their own endpoints, so they can never be mixed unlabeled
// into search results, and the rankings don't know about them.

const venueParams = z.object({ venueId: z.uuid() });
const offerParams = z.object({ offerId: z.uuid() });
const title = z.string().trim().min(1).max(80);
const body = z.string().trim().max(500);
const createBody = z.strictObject({
  title,
  body: body.default(''),
  startsOn: z.iso.date().optional(),
  endsOn: z.iso.date(),
});
const patchBody = z
  .strictObject({
    title: title.optional(),
    body: body.optional(),
    startsOn: z.iso.date().optional(),
    endsOn: z.iso.date().optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'Nothing to update' });
const hideBody = z.strictObject({ explanation: z.string().trim().min(1).max(1000) });
const listQuery = z.object({
  city: z.string().min(1).max(50),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
const highlightQuery = z.object({
  city: z.string().min(1).max(50),
  cuisine: z.string().min(1).max(50).optional(),
  limit: z.coerce.number().int().min(1).max(3).default(1),
});

export interface OfferRow {
  offer_id: string;
  title: string;
  body: string;
  starts_on: string;
  ends_on: string;
}

/** `o` = venue_offers. */
const OFFER_SELECT = `o.id as offer_id, o.title, o.body, o.starts_on, o.ends_on`;

/** Running today, not hidden, the venue's plan is active and it still has an owner. */
const OFFER_IS_PUBLIC = `o.hidden_at is null and today_sofia() between o.starts_on and o.ends_on
  and venue_has_plan(o.restaurant_id)
  and exists (select 1 from venue_owners vo where vo.restaurant_id = o.restaurant_id)`;

const serializeOffer = (o: OfferRow) => ({
  id: o.offer_id,
  title: o.title,
  body: o.body,
  startsOn: o.starts_on,
  endsOn: o.ends_on,
});

/** The offers a venue page shows. */
export async function loadPublicOffers(db: Queryable, venueId: string) {
  const { rows } = await db.query<OfferRow>(
    `select ${OFFER_SELECT} from venue_offers o where o.restaurant_id = $1 and ${OFFER_IS_PUBLIC}
      order by o.ends_on, o.created_at`,
    [venueId],
  );
  return rows.map(serializeOffer);
}

type ManagedOfferRow = OfferRow & { status: 'running' | 'upcoming' | 'ended' | 'hidden'; hidden_reason: string | null };
const MANAGED_SELECT = `${OFFER_SELECT}, o.hidden_reason,
  case when o.hidden_at is not null then 'hidden' when o.ends_on < today_sofia() then 'ended'
       when o.starts_on > today_sofia() then 'upcoming' else 'running' end as status`;
const serializeManaged = (o: ManagedOfferRow) => ({
  ...serializeOffer(o),
  status: o.status,
  hiddenReason: o.hidden_reason,
});

/** Every offer of a venue for its owner, newest first (the last 50). */
export async function loadManagedOffers(db: Queryable, venueId: string) {
  const { rows } = await db.query<ManagedOfferRow>(
    `select ${MANAGED_SELECT} from venue_offers o where o.restaurant_id = $1 order by o.created_at desc, o.id limit 50`,
    [venueId],
  );
  return rows.map(serializeManaged);
}

export function offerRoutes(app: FastifyInstance, deps: RouteDeps & { mailer: Mailer }) {
  const { db, cfg, mailer, photoUrls } = deps;

  async function cityId(slug: string): Promise<number> {
    const { rows } = await db.query<{ id: number }>(`select id from cities where slug = $1`, [slug]);
    if (!rows[0]) throw notFound('City');
    return rows[0].id;
  }

  /** The offer's dates must make sense and stay within the longest run. */
  async function checkDates(q: Queryable, startsOn: string, endsOn: string) {
    const fail = (path: string, message: string) =>
      new ApiError(400, 'validation_error', 'Invalid request', [{ path, message }]);
    if (endsOn < startsOn) throw fail('endsOn', 'Must not be before the start');
    if (endsOn < todayInSofia()) throw fail('endsOn', 'Must not be in the past');
    const maxDays = await setting(q, 'max_offer_days', 92);
    if (daysBetween(startsOn, endsOn) + 1 > maxDays) throw fail('endsOn', `An offer can run for at most ${maxDays} days`);
  }

  /** Locks the venue so the cap holds, then checks it (not counting `exceptId`). */
  async function checkOfferLimit(tx: Queryable, venueId: string, exceptId: string | null) {
    await tx.query(`select 1 from restaurants where id = $1 for no key update`, [venueId]);
    const max = await setting(tx, 'max_offers_per_venue', 3);
    const { rows } = await tx.query<{ n: number }>(
      `select count(*)::int as n from venue_offers
        where restaurant_id = $1 and hidden_at is null and ends_on >= today_sofia() and id is distinct from $2::uuid`,
      [venueId, exceptId],
    );
    if (rows[0]!.n >= max) {
      throw new ApiError(422, 'offer_limit_reached', `A venue can have at most ${max} running or upcoming offers`);
    }
  }

  async function managedOffer(id: string) {
    const { rows } = await db.query<ManagedOfferRow>(`select ${MANAGED_SELECT} from venue_offers o where o.id = $1`, [id]);
    return serializeManaged(rows[0]!);
  }

  async function offerVenue(offerId: string): Promise<string> {
    const { rows } = await db.query<{ restaurant_id: string }>(`select restaurant_id from venue_offers where id = $1`, [
      offerId,
    ]);
    if (!rows[0]) throw notFound('Offer');
    return rows[0].restaurant_id;
  }

  // ------------------------------------------------------------ public

  app.get('/v1/offers', async (req) => {
    const q = parse(listQuery, req.query);
    const offset = decodeCursor(q.cursor, isOffsetCursor)?.o ?? 0;
    const { rows } = await db.query<OfferRow & VenueRow>(
      `select ${OFFER_SELECT}, ${VENUE_SELECT}
         from venue_offers o
         join restaurants_with_scores r on r.id = o.restaurant_id
         join cities c on c.id = r.city_id
        where r.city_id = $1 and r.status = 'active' and venue_is_listed(r.verification_status) and ${OFFER_IS_PUBLIC}
        order by o.starts_on desc, o.created_at desc, o.id
        limit $2 offset $3`,
      [await cityId(q.city), q.limit + 1, offset],
    );
    return {
      items: rows.slice(0, q.limit).map((r) => ({ ...serializeOffer(r), venue: serializeVenueSummary(r, photoUrls) })),
      nextCursor: rows.length > q.limit ? encodeCursor({ o: offset + q.limit }) : null,
    };
  });

  app.get('/v1/highlights', async (req) => {
    const q = parse(highlightQuery, req.query);
    // A random pick on every request gives each paying venue the same share.
    const { rows } = await db.query<VenueRow>(
      `select ${VENUE_SELECT}
         from restaurants_with_scores r
         join cities c on c.id = r.city_id
        where r.id in (
          select v.id from venue_plans pl join restaurants v on v.id = pl.restaurant_id
           where pl.includes_highlight and pl.ended_at is null and today_sofia() between pl.starts_on and pl.ends_on
             and v.city_id = $1 and v.status = 'active' and v.is_claimed and venue_is_listed(v.verification_status)
             and ($2::text is null or exists (
                   select 1 from restaurant_cuisines rc join cuisines cu on cu.id = rc.cuisine_id
                    where rc.restaurant_id = v.id and cu.slug = $2))
           order by random()
           limit $3)
        order by random()`,
      [await cityId(q.city), q.cuisine ?? null, q.limit],
    );
    return { items: rows.map((v) => ({ venue: serializeVenueSummary(v, photoUrls), label: 'advertisement' as const })) };
  });

  // ------------------------------------------------------------ owner

  app.post(
    '/v1/venues/:venueId/offers',
    { config: { rateLimit: { max: 30, timeWindow: '1 hour' } } },
    async (req, reply) => {
      const auth = requireAuth(req);
      const { venueId } = parse(venueParams, req.params);
      const b = parse(createBody, req.body);
      await requireVenueManager(db, venueId, auth.profileId);
      await requirePlan(db, venueId);
      const startsOn = b.startsOn ?? todayInSofia();
      await checkDates(db, startsOn, b.endsOn);
      const id = await withTransaction(db, async (tx) => {
        await checkOfferLimit(tx, venueId, null);
        const { rows } = await tx.query<{ id: string }>(
          `insert into venue_offers (restaurant_id, title, body, starts_on, ends_on, created_by)
           values ($1, $2, $3, $4, $5, $6) returning id`,
          [venueId, b.title, b.body, startsOn, b.endsOn, auth.profileId],
        );
        return rows[0]!.id;
      });
      return reply.code(201).send(await managedOffer(id));
    },
  );

  app.patch('/v1/offers/:offerId', { config: { rateLimit: { max: 60, timeWindow: '1 hour' } } }, async (req) => {
    const auth = requireAuth(req);
    const { offerId } = parse(offerParams, req.params);
    const b = parse(patchBody, req.body);
    const venueId = await offerVenue(offerId);
    await requireVenueManager(db, venueId, auth.profileId);
    await requirePlan(db, venueId);
    await withTransaction(db, async (tx) => {
      await checkOfferLimit(tx, venueId, offerId);
      const { rows } = await tx.query<{ starts_on: string; ends_on: string; hidden_at: Date | null }>(
        `select starts_on, ends_on, hidden_at from venue_offers where id = $1 for update`,
        [offerId],
      );
      const before = rows[0];
      if (!before) throw notFound('Offer');
      if (before.hidden_at) throw offerHidden();
      await checkDates(tx, b.startsOn ?? before.starts_on, b.endsOn ?? before.ends_on);
      await tx.query(
        `update venue_offers set title = coalesce($2, title), body = coalesce($3, body),
                starts_on = coalesce($4::date, starts_on), ends_on = coalesce($5::date, ends_on)
          where id = $1`,
        [offerId, b.title ?? null, b.body ?? null, b.startsOn ?? null, b.endsOn ?? null],
      );
    });
    return managedOffer(offerId);
  });

  // Works without a plan too, so an owner can always take an offer down.
  app.delete('/v1/offers/:offerId', async (req, reply) => {
    const auth = requireAuth(req);
    const { offerId } = parse(offerParams, req.params);
    await requireVenueManager(db, await offerVenue(offerId), auth.profileId);
    // A hidden offer stays as the record of the decision (and why).
    const { rowCount } = await db.query(`delete from venue_offers where id = $1 and hidden_at is null`, [offerId]);
    if (!rowCount) throw offerHidden();
    return reply.code(204).send();
  });

  // ------------------------------------------------------------ admin

  app.post('/v1/admin/offers/:offerId/hide', async (req) => {
    const adminId = await requireAdmin(db, req);
    const { offerId } = parse(offerParams, req.params);
    const { explanation } = parse(hideBody, req.body);
    const venueId = await offerVenue(offerId);
    const { rows } = await db.query<{ title: string; name: string; name_latin: string | null }>(
      `update venue_offers o set hidden_at = now(), hidden_reason = $2, hidden_by = $3
         from restaurants r
        where o.id = $1 and o.hidden_at is null and r.id = o.restaurant_id
        returning o.title, r.name, r.name_latin`,
      [offerId, explanation, adminId],
    );
    const hidden = rows[0];
    if (!hidden) throw new ApiError(409, 'already_hidden', 'The offer is already hidden');
    const emailSent = await sendNotices(mailer, req.log, 'offer hidden', await venueOwners(db, venueId), (o) =>
      offerHiddenNotice(o, hidden, hidden.title, explanation, cfg),
    );
    return { ...(await managedOffer(offerId)), emailSent };
  });

  // After the owner objected and the decision was reviewed.
  app.post('/v1/admin/offers/:offerId/restore', async (req) => {
    await requireAdmin(db, req);
    const { offerId } = parse(offerParams, req.params);
    const venueId = await offerVenue(offerId);
    const { rows } = await db.query<{ title: string; name: string; name_latin: string | null }>(
      `update venue_offers o set hidden_at = null, hidden_reason = null, hidden_by = null
         from restaurants r
        where o.id = $1 and o.hidden_at is not null and r.id = o.restaurant_id
        returning o.title, r.name, r.name_latin`,
      [offerId],
    );
    const restored = rows[0];
    if (!restored) throw new ApiError(409, 'not_hidden', 'The offer is not hidden');
    const emailSent = await sendNotices(mailer, req.log, 'offer restored', await venueOwners(db, venueId), (o) =>
      offerRestoredNotice(o, restored, restored.title),
    );
    return { ...(await managedOffer(offerId)), emailSent };
  });
}

const offerHidden = () => new ApiError(409, 'offer_hidden', 'The offer was hidden by an administrator');
