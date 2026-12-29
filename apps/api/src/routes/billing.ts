import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { withTransaction, type Queryable } from '../db.js';
import type { RouteDeps } from '../deps.js';
import { closeOpenCheckout, planPrices, syncSubscription } from '../lib/billing.js';
import { isVenueOwner } from '../lib/claims.js';
import type { Mailer } from '../lib/email.js';
import { ApiError, forbidden, notFound, parse } from '../lib/errors.js';
import {
  invoiceDismissedNotice,
  invoiceRequestedNotice,
  invoiceWithdrawnNotice,
  loadActivePlan,
  loadUpcomingPlan,
  requireVenueManager,
  sendNotices,
  type Recipient,
} from '../lib/plans.js';
import { requireAdmin, requireAuth } from '../plugins/auth.js';

// Paying for a plan, on the website only: by card on Stripe's pages, or by
// asking for an invoice. The mobile app never links here (App Store rules).

const venueParams = z.object({ venueId: z.uuid() });
const requestParams = z.object({ requestId: z.uuid() });
const interval = z.enum(['month', 'year']);
const locale = z.enum(['bg', 'en']);
const checkoutBody = z.strictObject({ interval, locale: locale.default('bg') });
const portalBody = z.strictObject({ locale: locale.default('bg') });
/** One line of text: these go into an email to the administrator. */
const line = (max: number) =>
  z.string().trim().min(1).max(max).regex(/^[^\p{Cc}\p{Zl}\p{Zp}]*$/u, { message: 'Must be one line' });
const invoiceBody = z.strictObject({
  companyName: line(200),
  eik: z.string().trim().regex(/^(\d{9}|\d{13})$/, { message: 'Must be 9 or 13 digits' }),
  vatNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}[0-9A-Z]{2,13}$/, { message: 'Not a VAT number' })
    .optional(),
  address: line(300),
  email: z.email().max(254),
  interval,
});
const adminListQuery = z.object({ status: z.enum(['open', 'paid', 'dismissed']).default('open') });
const dismissBody = z.strictObject({ note: z.string().trim().min(1).max(500) });

export interface InvoiceRequestRow {
  id: string;
  company_name: string;
  eik: string;
  vat_number: string | null;
  address: string;
  email: string;
  billing_interval: 'month' | 'year';
  amount_cents: number;
  status: 'open' | 'paid' | 'dismissed';
  created_at: Date;
}

const REQUEST_SELECT = `ir.id, ir.company_name, ir.eik, ir.vat_number, ir.address, ir.email, ir.billing_interval,
  ir.amount_cents, ir.status, ir.created_at`;

const serializeRequest = (r: InvoiceRequestRow) => ({
  id: r.id,
  companyName: r.company_name,
  eik: r.eik,
  vatNumber: r.vat_number,
  address: r.address,
  email: r.email,
  interval: r.billing_interval,
  amountCents: r.amount_cents,
  status: r.status,
  createdAt: r.created_at.toISOString(),
});

const PG_UNIQUE_VIOLATION = '23505';
const planActive = () => new ApiError(409, 'plan_active', 'The venue already has a plan');
const invoicePending = () => new ApiError(409, 'invoice_request_pending', 'The venue already has an open invoice request');
const cardsUnavailable = () => new ApiError(503, 'card_payments_unavailable', 'Card payments are not available right now');

/** A plan now, or one already agreed for later. */
async function hasOrWillHavePlan(db: Queryable, venueId: string): Promise<boolean> {
  const { rows } = await db.query<{ ok: boolean }>(
    `select venue_has_plan($1) or exists (
       select 1 from venue_plans where restaurant_id = $1 and ended_at is null and ends_on >= today_sofia()) as ok`,
    [venueId],
  );
  return rows[0]!.ok;
}

export function billingRoutes(app: FastifyInstance, deps: RouteDeps & { mailer: Mailer }) {
  const { db, cfg, mailer, stripe } = deps;

  const team: Recipient = { email: cfg.CONTACT_EMAIL, display_name: null, locale: 'bg' };
  const planUrl = (venueId: string, lang: 'bg' | 'en', query = '') =>
    `${cfg.WEB_BASE_URL}${lang === 'en' ? '/en' : ''}/business/venues/${venueId}/plan${query}`;

  /** Owners only: an administrator must not start a payment in someone's name. */
  async function requireOwner(venueId: string, profileId: string) {
    await requireVenueManager(db, venueId, profileId);
    if (!(await isVenueOwner(db, venueId, profileId))) throw forbidden();
  }

  app.get('/v1/plans', async () => {
    const prices = await planPrices(db);
    return {
      currency: 'EUR' as const,
      cardPayments: stripe !== null,
      prices: (['month', 'year'] as const).map((i) => ({ interval: i, amountCents: prices[i] })),
    };
  });

  app.get('/v1/venues/:venueId/subscription', async (req) => {
    const auth = requireAuth(req);
    const { venueId } = parse(venueParams, req.params);
    // Also when the venue is no longer listed: its owner may still be paying.
    if (!(await isVenueOwner(db, venueId, auth.profileId))) await requireVenueManager(db, venueId, auth.profileId);
    const [plan, sub, request] = await Promise.all([
      loadActivePlan(db, venueId),
      db.query<{
        status: string;
        billing_interval: 'month' | 'year';
        current_period_end: Date;
        cancel_at_period_end: boolean;
        profile_id: string | null;
        live: boolean;
      }>(
        `select status, billing_interval, current_period_end, cancel_at_period_end, profile_id,
                subscription_is_live(status, current_period_start, current_period_end) as live
           from venue_subscriptions where restaurant_id = $1 order by live desc, created_at desc limit 1`,
        [venueId],
      ),
      db.query<InvoiceRequestRow>(
        `select ${REQUEST_SELECT} from invoice_requests ir where ir.restaurant_id = $1 and ir.status = 'open'`,
        [venueId],
      ),
    ]);
    const upcoming = await loadUpcomingPlan(db, venueId, plan?.endsOn ?? null);
    const s = sub.rows[0];
    // Live in our books or not, an unpaid subscription still needs a new card.
    const pastDue = s?.status === 'past_due' || s?.status === 'unpaid';
    return {
      plan: plan && { startsOn: plan.startsOn, endsOn: plan.endsOn, includesHighlight: plan.includesHighlight },
      upcomingPlan: upcoming,
      source: plan?.source ?? null,
      status: pastDue ? 'past_due' : plan ? 'active' : s && s.status !== 'incomplete' ? 'canceled' : 'none',
      interval: s?.billing_interval ?? null,
      currentPeriodEnd: s?.current_period_end.toISOString() ?? null,
      cancelAtPeriodEnd: s?.cancel_at_period_end ?? false,
      canManageBilling: Boolean(stripe && s && s.profile_id === auth.profileId),
      invoiceRequest: request.rows[0] ? serializeRequest(request.rows[0]) : null,
    };
  });

  // ------------------------------------------------------------ card

  app.post(
    '/v1/venues/:venueId/billing/checkout',
    { config: { rateLimit: { max: 20, timeWindow: '1 hour' } } },
    async (req) => {
      const auth = requireAuth(req);
      const { venueId } = parse(venueParams, req.params);
      const b = parse(checkoutBody, req.body);
      await requireOwner(venueId, auth.profileId);
      if (!stripe) throw cardsUnavailable();

      try {
        const result = await withTransaction(db, async (tx): Promise<{ url: string } | { paid: string }> => {
          await tx.query(`insert into venue_billing (restaurant_id) values ($1) on conflict do nothing`, [venueId]);
          // One checkout per venue at a time, across owners and tabs.
          const paid = await closeOpenCheckout(tx, stripe, venueId);
          if (paid) return { paid };
          if (await hasOrWillHavePlan(tx, venueId)) throw planActive();
          const invoiced = await tx.query(`select 1 from invoice_requests where restaurant_id = $1 and status = 'open'`, [venueId]);
          // Or the venue would be sent an invoice for what it paid by card.
          if (invoiced.rowCount) throw invoicePending();
          const unsettled = await tx.query(
            `select 1 from venue_subscriptions
              where restaurant_id = $1 and status in ('active', 'trialing', 'past_due', 'unpaid')`,
            [venueId],
          );
          // It would be charged again once a new card works: the portal is the way.
          if (unsettled.rowCount) throw planActive();

          const me = await tx.query<{ email: string; customer: string | null }>(
            `select email, (select stripe_customer_id from venue_subscriptions
                             where profile_id = p.id and restaurant_id = $2 order by created_at desc limit 1) as customer
               from profiles p where id = $1`,
            [auth.profileId, venueId],
          );
          const session = await stripe.createCheckout({
            venueId,
            profileId: auth.profileId,
            email: me.rows[0]!.email,
            customerId: me.rows[0]!.customer,
            interval: b.interval,
            amountCents: (await planPrices(tx))[b.interval],
            locale: b.locale,
            successUrl: planUrl(venueId, b.locale, '?checkout=success'),
            cancelUrl: planUrl(venueId, b.locale, '?checkout=cancelled'),
          });
          await tx.query(`update venue_billing set stripe_checkout_id = $2 where restaurant_id = $1`, [venueId, session.id]);
          return { url: session.url };
        });
        if ('url' in result) return result;
        // The last checkout was paid and its webhook had not arrived yet.
        await syncSubscription(db, stripe, req.log, result.paid);
      } catch (err) {
        if (err instanceof ApiError) throw err;
        req.log.error({ err, venueId }, 'Stripe checkout failed');
        throw cardsUnavailable();
      }
      throw planActive();
    },
  );

  app.post(
    '/v1/venues/:venueId/billing/portal',
    { config: { rateLimit: { max: 30, timeWindow: '1 hour' } } },
    async (req) => {
      const auth = requireAuth(req);
      const { venueId } = parse(venueParams, req.params);
      const b = parse(portalBody, req.body);
      // Also when the venue is no longer listed, so a subscription can always be cancelled.
      if (!(await isVenueOwner(db, venueId, auth.profileId))) await requireOwner(venueId, auth.profileId);
      if (!stripe) throw cardsUnavailable();
      // The portal shows card and address: only for the owner who subscribed.
      const { rows } = await db.query<{ stripe_customer_id: string }>(
        `select stripe_customer_id from venue_subscriptions where restaurant_id = $1 and profile_id = $2
          order by created_at desc limit 1`,
        [venueId, auth.profileId],
      );
      if (!rows[0]) throw new ApiError(409, 'no_card_subscription', 'You have no card subscription for this venue');
      try {
        return { url: await stripe.createPortal(rows[0].stripe_customer_id, b.locale, planUrl(venueId, b.locale)) };
      } catch (err) {
        req.log.error({ err, venueId }, 'Stripe portal failed');
        throw cardsUnavailable();
      }
    },
  );

  // Signature checks need the body exactly as sent, so this route has its own parser.
  void app.register(async (scope) => {
    scope.removeContentTypeParser('application/json');
    scope.addContentTypeParser('application/json', { parseAs: 'buffer', bodyLimit: 1024 * 1024 }, (_req, body, done) =>
      done(null, body),
    );
    scope.post('/v1/webhooks/stripe', { config: { rateLimit: false } }, async (req, reply) => {
      if (!stripe) throw notFound('Route');
      const signature = req.headers['stripe-signature'];
      let subscriptionId: string | null;
      try {
        subscriptionId = await stripe.readWebhook(req.body as Buffer, typeof signature === 'string' ? signature : '');
      } catch (err) {
        req.log.warn({ err }, 'Stripe webhook refused');
        throw new ApiError(400, 'invalid_signature', 'The webhook signature is not valid');
      }
      // An error here answers 500, and Stripe sends the event again later.
      if (subscriptionId) await syncSubscription(db, stripe, req.log, subscriptionId);
      return reply.code(204).send();
    });
  });

  // ------------------------------------------------------------ invoice

  app.post(
    '/v1/venues/:venueId/billing/invoice-request',
    { config: { rateLimit: { max: 10, timeWindow: '1 day' } } },
    async (req, reply) => {
      const auth = requireAuth(req);
      const { venueId } = parse(venueParams, req.params);
      const b = parse(invoiceBody, req.body);
      await requireOwner(venueId, auth.profileId);
      const row = await withTransaction(db, async (tx) => {
        // The same lock as checkout: a card page must not open while the invoice is being asked for.
        await tx.query(`insert into venue_billing (restaurant_id) values ($1) on conflict do nothing`, [venueId]);
        await tx.query(`select 1 from venue_billing where restaurant_id = $1 for update`, [venueId]);
        if (await hasOrWillHavePlan(tx, venueId)) throw planActive();
        if (stripe) {
          const paid = await closeOpenCheckout(tx, stripe, venueId).catch((err: unknown) => {
            req.log.error({ err, venueId }, 'could not close an open Stripe checkout');
            return null;
          });
          if (paid) throw planActive();
        }
        const { rows } = await tx.query<InvoiceRequestRow & { venue_name: string }>(
          `insert into invoice_requests as ir (restaurant_id, profile_id, company_name, eik, vat_number, address, email,
                  billing_interval, amount_cents)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           returning ${REQUEST_SELECT}, (select name from restaurants where id = ir.restaurant_id) as venue_name`,
          [venueId, auth.profileId, b.companyName, b.eik, b.vatNumber ?? null, b.address, b.email, b.interval, (await planPrices(tx))[b.interval]],
        );
        return rows[0]!;
      }).catch((err: { code?: string }) => {
        throw err.code === PG_UNIQUE_VIOLATION ? invoicePending() : err;
      });
      const request = serializeRequest(row);
      await sendNotices(mailer, req.log, 'invoice requested', [team], () => invoiceRequestedNotice(row.venue_name, request));
      return reply.code(201).send(request);
    },
  );

  app.delete('/v1/venues/:venueId/billing/invoice-request', async (req, reply) => {
    const auth = requireAuth(req);
    const { venueId } = parse(venueParams, req.params);
    await requireOwner(venueId, auth.profileId);
    const { rows } = await db.query<{ company_name: string; venue_name: string }>(
      `delete from invoice_requests ir where restaurant_id = $1 and status = 'open'
       returning company_name, (select name from restaurants where id = ir.restaurant_id) as venue_name`,
      [venueId],
    );
    const r = rows[0];
    if (!r) throw notFound('Invoice request');
    await sendNotices(mailer, req.log, 'invoice request withdrawn', [team], () => invoiceWithdrawnNotice(r.venue_name, r.company_name));
    return reply.code(204).send();
  });

  app.get('/v1/admin/invoice-requests', async (req) => {
    await requireAdmin(db, req);
    const { status } = parse(adminListQuery, req.query);
    const { rows } = await db.query<InvoiceRequestRow & { venue_id: string; venue_name: string; venue_name_latin: string | null }>(
      `select ${REQUEST_SELECT}, r.id as venue_id, r.name as venue_name, r.name_latin as venue_name_latin
         from invoice_requests ir join restaurants r on r.id = ir.restaurant_id
        where ir.status = $1
        order by ${status === 'open' ? 'ir.created_at' : 'ir.closed_at desc'}, ir.id limit 100`,
      [status],
    );
    return {
      items: rows.map((r) => ({
        ...serializeRequest(r),
        venue: { id: r.venue_id, name: r.venue_name, nameLatin: r.venue_name_latin },
      })),
    };
  });

  app.post('/v1/admin/invoice-requests/:requestId/dismiss', async (req, reply) => {
    await requireAdmin(db, req);
    const { requestId } = parse(requestParams, req.params);
    const { note } = parse(dismissBody, req.body);
    const { rows } = await db.query<Recipient & { name: string; name_latin: string | null }>(
      `update invoice_requests ir set status = 'dismissed', closed_at = now()
         from profiles p, restaurants r
        where ir.id = $1 and ir.status = 'open' and p.id = ir.profile_id and r.id = ir.restaurant_id
        returning p.email, p.display_name, p.locale, r.name, r.name_latin`,
      [requestId],
    );
    const r = rows[0];
    if (!r) throw notFound('Invoice request');
    await sendNotices(mailer, req.log, 'invoice request dismissed', [r], () => invoiceDismissedNotice(r, r, note, cfg));
    return reply.code(204).send();
  });
}
