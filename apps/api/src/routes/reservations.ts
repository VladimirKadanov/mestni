import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { withTransaction, type Queryable } from '../db.js';
import type { RouteDeps } from '../deps.js';
import { isVenueOwner, setting } from '../lib/claims.js';
import { daysBetween, sofiaDateTime, todayInSofia } from '../lib/dates.js';
import type { Mailer } from '../lib/email.js';
import { ApiError, forbidden, notFound, parse } from '../lib/errors.js';
import { requirePlan, requireVenueManager } from '../lib/plans.js';
import {
  notifyGuest,
  notifyVenue,
  RESERVATION_FROM,
  RESERVATION_SELECT,
  serializeMyReservation,
  serializeVenueReservation,
  type ReservationRow,
} from '../lib/reservations.js';
import { requireAuth } from '../plugins/auth.js';
import { phoneSchema } from './claims.js';
import { assertVenueExists } from './reviews.js';

const venueParams = z.object({ venueId: z.uuid() });
const reservationParams = z.object({ reservationId: z.uuid() });

const settingsBody = z.strictObject({
  enabled: z.boolean(),
  maxPartySize: z.number().int().min(1).max(50),
  minNoticeHours: z.number().int().min(0).max(168),
  maxDaysAhead: z.number().int().min(1).max(365),
});
const createBody = z.strictObject({
  date: z.iso.date(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Must be HH:MM' }),
  partySize: z.number().int().min(1).max(50),
  // One line: it goes into an email to the venue.
  guestName: z.string().trim().min(1).max(80).regex(/^[^\p{Cc}\p{Zl}\p{Zp}]*$/u, { message: 'Must be one line' }),
  guestPhone: phoneSchema,
  note: z.string().trim().max(500).optional(),
});
const decisionBody = z.strictObject({ note: z.string().trim().max(500).optional() }).optional();
const scopeQuery = z.object({ scope: z.enum(['upcoming', 'past']).default('upcoming') });

export interface ReservationSettings {
  enabled: boolean;
  maxPartySize: number;
  minNoticeHours: number;
  maxDaysAhead: number;
}

/** The venue's settings; the column defaults (switched off) when it never saved any. */
export async function loadReservationSettings(db: Queryable, venueId: string): Promise<ReservationSettings> {
  const { rows } = await db.query<ReservationSettings>(
    `select enabled, max_party_size as "maxPartySize", min_notice_hours as "minNoticeHours",
            max_days_ahead as "maxDaysAhead"
       from venue_reservation_settings where restaurant_id = $1`,
    [venueId],
  );
  return rows[0] ?? { enabled: false, maxPartySize: 8, minNoticeHours: 2, maxDaysAhead: 60 };
}

/** What a guest can book, or null when the venue takes no reservations (switched off, no plan, closed, no owner). */
export async function loadBookable(db: Queryable, venueId: string) {
  const { rows } = await db.query<Omit<ReservationSettings, 'enabled'>>(
    `select s.max_party_size as "maxPartySize", s.min_notice_hours as "minNoticeHours", s.max_days_ahead as "maxDaysAhead"
       from venue_reservation_settings s join restaurants r on r.id = s.restaurant_id
      where s.restaurant_id = $1 and s.enabled and r.status = 'active' and r.is_claimed
        and venue_has_plan(s.restaurant_id)`,
    [venueId],
  );
  return rows[0] ?? null;
}

const SCOPE_WHERE = {
  // A table stays in "upcoming" for the evening it is for.
  upcoming: `rs.starts_at > now() - interval '3 hours'`,
  past: `rs.starts_at <= now() - interval '3 hours'`,
};
const SCOPE_ORDER = { upcoming: 'rs.starts_at, rs.id', past: 'rs.starts_at desc, rs.id' };

export function reservationRoutes(app: FastifyInstance, deps: RouteDeps & { mailer: Mailer }) {
  const { db, mailer } = deps;

  async function load(id: string): Promise<ReservationRow | undefined> {
    const { rows } = await db.query<ReservationRow>(
      `select ${RESERVATION_SELECT} from ${RESERVATION_FROM} where rs.id = $1`,
      [id],
    );
    return rows[0];
  }

  // ------------------------------------------------------------ guest

  app.post(
    '/v1/venues/:venueId/reservations',
    { config: { rateLimit: { max: 30, timeWindow: '1 hour' } } },
    async (req, reply) => {
      const auth = requireAuth(req);
      const { venueId } = parse(venueParams, req.params);
      const b = parse(createBody, req.body);
      await assertVenueExists(db, venueId);
      const rules = await loadBookable(db, venueId);
      if (!rules) throw new ApiError(422, 'reservations_unavailable', 'This venue does not take reservations in the app');
      if (b.partySize > rules.maxPartySize) {
        throw new ApiError(422, 'party_too_large', `The venue takes parties of up to ${rules.maxPartySize}`);
      }
      if (daysBetween(todayInSofia(), b.date) > rules.maxDaysAhead) {
        throw new ApiError(422, 'too_far_ahead', `The venue takes reservations up to ${rules.maxDaysAhead} days ahead`);
      }
      const at = (
        await db.query<{ at: Date }>(`select ($1::date + $2::time) at time zone 'Europe/Sofia' as at`, [b.date, b.time])
      ).rows[0]!.at;
      // The hour skipped when the clocks go forward doesn't exist.
      const local = sofiaDateTime(at);
      if (local.date !== b.date || local.time !== b.time) {
        throw new ApiError(400, 'validation_error', 'Invalid request', [{ path: 'time', message: 'No such time on this day' }]);
      }
      // Also covers times in the past, when the venue needs no notice.
      if (at.getTime() <= Date.now() + rules.minNoticeHours * 3_600_000) {
        throw new ApiError(422, 'too_soon', `The venue needs at least ${rules.minNoticeHours} hours' notice`);
      }

      const id = await withTransaction(db, async (tx) => {
        // Serializes requests per person, so the cap holds.
        await tx.query(`select 1 from profiles where id = $1 for update`, [auth.profileId]);
        const max = await setting(tx, 'max_open_reservations', 5);
        const open = await tx.query<{ n: number; same: boolean }>(
          `select count(*)::int as n, coalesce(bool_or(restaurant_id = $2 and starts_at = $3), false) as same
             from reservations where profile_id = $1 and status in ('pending', 'confirmed') and starts_at > now()`,
          [auth.profileId, venueId, at],
        );
        if (open.rows[0]!.same) {
          throw new ApiError(409, 'reservation_exists', 'You already have a reservation here for this time');
        }
        if (open.rows[0]!.n >= max) {
          throw new ApiError(422, 'reservation_limit_reached', `You can have at most ${max} upcoming reservations`);
        }
        const perDay = await setting(tx, 'max_reservation_requests_per_day', 10);
        const recent = await tx.query<{ n: number }>(
          `select count(*)::int as n from reservations where profile_id = $1 and created_at > now() - interval '1 day'`,
          [auth.profileId],
        );
        if (recent.rows[0]!.n >= perDay) {
          throw new ApiError(422, 'reservation_limit_reached', `You can send at most ${perDay} requests a day`);
        }
        const { rows } = await tx.query<{ id: string }>(
          `insert into reservations (restaurant_id, profile_id, starts_at, party_size, guest_name, guest_phone, note)
           values ($1, $2, $3, $4, $5, $6, $7) returning id`,
          [venueId, auth.profileId, at, b.partySize, b.guestName, b.guestPhone, b.note || null],
        );
        await tx.query(`select count_venue_event($1, 'reservation')`, [venueId]);
        return rows[0]!.id;
      });
      const saved = (await load(id))!;
      await notifyVenue(db, mailer, req.log, 'requested', saved);
      return reply.code(201).send(serializeMyReservation(saved));
    },
  );

  app.get('/v1/me/reservations', async (req) => {
    const auth = requireAuth(req);
    const { scope } = parse(scopeQuery, req.query);
    const { rows } = await db.query<ReservationRow>(
      `select ${RESERVATION_SELECT} from ${RESERVATION_FROM}
        where rs.profile_id = $1 and ${SCOPE_WHERE[scope]} order by ${SCOPE_ORDER[scope]} limit 100`,
      [auth.profileId],
    );
    return { items: rows.map(serializeMyReservation) };
  });

  app.post('/v1/me/reservations/:reservationId/cancel', async (req) => {
    const auth = requireAuth(req);
    const { reservationId } = parse(reservationParams, req.params);
    await withTransaction(db, async (tx) => {
      const r = await lock(tx, reservationId);
      // Someone else's reservation looks the same as a missing one.
      if (!r || r.profile_id !== auth.profileId) throw notFound('Reservation');
      if (!r.open) throw notOpen();
      await tx.query(`update reservations set status = 'cancelled_by_guest', decided_at = now() where id = $1`, [
        reservationId,
      ]);
    });
    const saved = (await load(reservationId))!;
    await notifyVenue(db, mailer, req.log, 'cancelled', saved);
    return serializeMyReservation(saved);
  });

  // ------------------------------------------------------------ venue

  app.put('/v1/venues/:venueId/reservation-settings', async (req) => {
    const auth = requireAuth(req);
    const { venueId } = parse(venueParams, req.params);
    const b = parse(settingsBody, req.body);
    await requireVenueManager(db, venueId, auth.profileId);
    // Switching off always works, also after the plan ended.
    if (b.enabled) await requirePlan(db, venueId);
    await db.query(
      `insert into venue_reservation_settings (restaurant_id, enabled, max_party_size, min_notice_hours, max_days_ahead)
       values ($1, $2, $3, $4, $5)
       on conflict (restaurant_id) do update set enabled = excluded.enabled, max_party_size = excluded.max_party_size,
         min_notice_hours = excluded.min_notice_hours, max_days_ahead = excluded.max_days_ahead`,
      [venueId, b.enabled, b.maxPartySize, b.minNoticeHours, b.maxDaysAhead],
    );
    return loadReservationSettings(db, venueId);
  });

  // Owners only, not administrators: these are guests' names and phones.
  app.get('/v1/venues/:venueId/reservations', async (req) => {
    const auth = requireAuth(req);
    const { venueId } = parse(venueParams, req.params);
    const { scope } = parse(scopeQuery, req.query);
    if (!(await isVenueOwner(db, venueId, auth.profileId))) throw forbidden();
    const { rows } = await db.query<ReservationRow>(
      `select ${RESERVATION_SELECT} from ${RESERVATION_FROM}
        where rs.restaurant_id = $1 and ${SCOPE_WHERE[scope]} order by ${SCOPE_ORDER[scope]} limit 200`,
      [venueId],
    );
    return { items: rows.map(serializeVenueReservation), acceptingNew: Boolean(await loadBookable(db, venueId)) };
  });

  // An owner can answer requests already made even if the plan has ended since.
  async function decide(id: string, profileId: string, action: 'confirm' | 'decline', note: string | null) {
    return withTransaction(db, async (tx) => {
      const r = await lock(tx, id);
      if (!r || !(await isVenueOwner(tx, r.restaurant_id, profileId))) throw notFound('Reservation');
      if (!r.open || (action === 'confirm' && r.status === 'confirmed')) throw notOpen();
      const status =
        action === 'confirm' ? 'confirmed' : r.status === 'confirmed' ? 'cancelled_by_venue' : 'declined';
      await tx.query(`update reservations set status = $2, venue_note = $3, decided_at = now() where id = $1`, [
        id,
        status,
        note,
      ]);
      return status;
    });
  }

  for (const action of ['confirm', 'decline'] as const) {
    app.post(`/v1/reservations/:reservationId/${action}`, async (req) => {
      const auth = requireAuth(req);
      const { reservationId } = parse(reservationParams, req.params);
      const note = parse(decisionBody, req.body ?? undefined)?.note || null;
      const status = await decide(reservationId, auth.profileId, action, note);
      const saved = (await load(reservationId))!;
      const emailSent = await notifyGuest(mailer, req.log, status, saved);
      return { ...serializeVenueReservation(saved), emailSent };
    });
  }
}

/** Locks a reservation; `open` = still ahead and neither declined nor cancelled. */
async function lock(tx: PoolClient, id: string) {
  const { rows } = await tx.query<{ profile_id: string; restaurant_id: string; status: string; open: boolean }>(
    `select profile_id, restaurant_id, status, status in ('pending', 'confirmed') and starts_at > now() as open
       from reservations where id = $1 for update`,
    [id],
  );
  return rows[0];
}

const notOpen = () =>
  new ApiError(409, 'reservation_closed', 'The reservation was already answered, cancelled or is in the past');
