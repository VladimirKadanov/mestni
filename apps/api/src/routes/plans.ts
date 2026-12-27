import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { withTransaction } from '../db.js';
import type { RouteDeps } from '../deps.js';
import { closeOpenCheckout } from '../lib/billing.js';
import type { Mailer } from '../lib/email.js';
import { daysBetween, todayInSofia } from '../lib/dates.js';
import { ApiError, notFound, parse } from '../lib/errors.js';
import { loadActivePlan, planStartedNotice, requireVenueManager, sendNotices, venueOwners } from '../lib/plans.js';
import { requireAdmin, requireAuth } from '../plugins/auth.js';
import { loadManagedOffers } from './offers.js';
import { loadReservationSettings } from './reservations.js';

// Paid plans. Administrators switch them on after an invoice is paid (or as a
// free trial); owners see their plan and what it unlocks in GET .../manage.

const venueParams = z.object({ venueId: z.uuid() });
const planParams = z.object({ planId: z.uuid() });
// A typo in the year shouldn't give a venue a plan for centuries.
const planDate = z.iso.date().refine((d) => d >= '2026-01-01' && daysBetween(todayInSofia(), d) <= 3 * 366, {
  message: 'Must be within the next 3 years',
});
const createBody = z
  .strictObject({
    startsOn: planDate.optional(),
    endsOn: planDate,
    includesHighlight: z.boolean().default(false),
    source: z.enum(['invoice', 'trial']),
    note: z.string().trim().max(500).optional(),
    /** The invoice request this plan answers; it is closed as paid. */
    invoiceRequestId: z.uuid().optional(),
  })
  .refine((b) => b.endsOn >= (b.startsOn ?? todayInSofia()), {
    message: 'Must not be before the start',
    path: ['endsOn'],
  })
  .refine((b) => b.endsOn >= todayInSofia(), { message: 'Must not be in the past', path: ['endsOn'] });
const adminListQuery = z.object({ venueId: z.uuid().optional() });

interface PlanRow {
  id: string;
  starts_on: string;
  ends_on: string;
  includes_highlight: boolean;
  source: 'invoice' | 'trial';
  note: string | null;
  created_at: Date;
  ended_at: Date | null;
  status: 'active' | 'upcoming' | 'ended';
  venue_id: string;
  venue_name: string;
  venue_name_latin: string | null;
}

/** `pl` = venue_plans, `r` = restaurants. */
const PLAN_SELECT = `
  pl.id, pl.starts_on, pl.ends_on, pl.includes_highlight, pl.source, pl.note, pl.created_at, pl.ended_at,
  case when pl.ended_at is not null or pl.ends_on < today_sofia() then 'ended'
       when pl.starts_on > today_sofia() then 'upcoming' else 'active' end as status,
  r.id as venue_id, r.name as venue_name, r.name_latin as venue_name_latin`;

function serializeAdminPlan(p: PlanRow) {
  return {
    id: p.id,
    venue: { id: p.venue_id, name: p.venue_name, nameLatin: p.venue_name_latin },
    status: p.status,
    startsOn: p.starts_on,
    endsOn: p.ends_on,
    includesHighlight: p.includes_highlight,
    source: p.source,
    note: p.note,
    createdAt: p.created_at.toISOString(),
    endedAt: p.ended_at?.toISOString() ?? null,
  };
}

const PG_EXCLUSION_VIOLATION = '23P01';
const planOverlap = () => new ApiError(409, 'plan_overlap', 'The venue already has a plan in this period');

export function planRoutes(app: FastifyInstance, deps: RouteDeps & { mailer: Mailer }) {
  const { db, cfg, mailer, stripe } = deps;

  // ------------------------------------------------------------ owner

  app.get('/v1/venues/:venueId/manage', async (req) => {
    const auth = requireAuth(req);
    const { venueId } = parse(venueParams, req.params);
    await requireVenueManager(db, venueId, auth.profileId);
    const [plan, offers, reservationSettings, pending] = await Promise.all([
      loadActivePlan(db, venueId),
      loadManagedOffers(db, venueId),
      loadReservationSettings(db, venueId),
      db.query<{ n: number }>(
        `select count(*)::int as n from reservations
          where restaurant_id = $1 and status = 'pending' and starts_at > now()`,
        [venueId],
      ),
    ]);
    return {
      plan: plan && { startsOn: plan.startsOn, endsOn: plan.endsOn, includesHighlight: plan.includesHighlight },
      offers,
      reservationSettings,
      pendingReservations: pending.rows[0]!.n,
      contactEmail: cfg.CONTACT_EMAIL,
    };
  });

  // ------------------------------------------------------------ admin

  app.get('/v1/admin/plans', async (req) => {
    await requireAdmin(db, req);
    const { venueId } = parse(adminListQuery, req.query);
    const { rows } = await db.query<PlanRow>(
      `select * from (
         select ${PLAN_SELECT} from venue_plans pl join restaurants r on r.id = pl.restaurant_id
          where $1::uuid is null or pl.restaurant_id = $1
       ) p
       order by case status when 'active' then 0 when 'upcoming' then 1 else 2 end,
                case when status <> 'ended' then ends_on end, ends_on desc, id
       limit 200`,
      [venueId ?? null],
    );
    return { items: rows.map(serializeAdminPlan) };
  });

  app.post('/v1/admin/venues/:venueId/plans', async (req, reply) => {
    const adminId = await requireAdmin(db, req);
    const { venueId } = parse(venueParams, req.params);
    const body = parse(createBody, req.body);
    const venue = await db.query<{ name: string; name_latin: string | null }>(
      `select name, name_latin from restaurants where id = $1`,
      [venueId],
    );
    if (!venue.rows[0]) throw notFound('Venue');
    const owners = await venueOwners(db, venueId);
    // Without an owner nobody could publish offers or answer reservations.
    if (owners.length === 0) throw new ApiError(422, 'venue_not_claimed', 'The venue has no confirmed owner');

    let id: string;
    try {
      id = await withTransaction(db, async (tx) => {
        // A card subscription renews by itself, so any later period would be
        // paid twice; once cancelled, a plan may follow its last day.
        const card = await tx.query(
          `select 1 from venue_subscriptions where restaurant_id = $1
              and status in ('active', 'trialing', 'past_due', 'unpaid')
              and not (cancel_at_period_end and status in ('active', 'trialing')
                       and coalesce($2::date, today_sofia()) >= (current_period_end at time zone 'Europe/Sofia')::date)`,
          [venueId, body.startsOn ?? null],
        );
        if (card.rowCount) throw planOverlap();
        // An owner could still pay on a checkout page opened earlier (if this
        // fails, a payment there is refunded when its webhook arrives).
        if (stripe) {
          const paid = await closeOpenCheckout(tx, stripe, venueId).catch((err: unknown) => {
            req.log.error({ err, venueId }, 'could not close an open Stripe checkout');
            return null;
          });
          if (paid) throw planOverlap();
        }
        const inserted = await tx.query<{ id: string }>(
          `insert into venue_plans (restaurant_id, starts_on, ends_on, includes_highlight, source, note, created_by)
           values ($1, coalesce($2::date, today_sofia()), $3, $4, $5, $6, $7) returning id`,
          [venueId, body.startsOn ?? null, body.endsOn, body.includesHighlight, body.source, body.note || null, adminId],
        );
        const planId = inserted.rows[0]!.id;
        if (body.invoiceRequestId) {
          const closed = await tx.query(
            `update invoice_requests set status = 'paid', closed_at = now(), plan_id = $3
              where id = $1 and restaurant_id = $2 and status = 'open'`,
            [body.invoiceRequestId, venueId, planId],
          );
          if (!closed.rowCount) throw notFound('Invoice request');
        }
        return planId;
      });
    } catch (err) {
      if ((err as { code?: string }).code === PG_EXCLUSION_VIOLATION) {
        throw planOverlap();
      }
      throw err;
    }
    const plan = (await loadPlan(id))!;
    const emailSent = await sendNotices(mailer, req.log, 'plan started', owners, (o) =>
      planStartedNotice(o, venue.rows[0]!, serializeAdminPlan(plan), cfg),
    );
    return reply.code(201).send({ ...serializeAdminPlan(plan), emailSent });
  });

  app.post('/v1/admin/plans/:planId/end', async (req) => {
    await requireAdmin(db, req);
    const { planId } = parse(planParams, req.params);
    const { rowCount } = await db.query(
      `update venue_plans set ended_at = now() where id = $1 and ended_at is null and ends_on >= today_sofia()`,
      [planId],
    );
    const plan = await loadPlan(planId);
    if (!plan) throw notFound('Plan');
    if (!rowCount) throw new ApiError(409, 'plan_ended', 'The plan has already ended');
    return serializeAdminPlan(plan);
  });

  async function loadPlan(id: string): Promise<PlanRow | undefined> {
    const { rows } = await db.query<PlanRow>(
      `select ${PLAN_SELECT} from venue_plans pl join restaurants r on r.id = pl.restaurant_id where pl.id = $1`,
      [id],
    );
    return rows[0];
  }
}
