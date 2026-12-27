import type { FastifyBaseLogger } from 'fastify';
import { z } from 'zod';
import { withTransaction, type Db, type Queryable } from '../db.js';
import { setting } from './claims.js';
import type { BillingInterval, StripeGateway } from './stripe.js';

export async function planPrices(db: Queryable): Promise<Record<BillingInterval, number>> {
  return {
    month: await setting(db, 'plan_price_month_cents', 2900),
    year: await setting(db, 'plan_price_year_cents', 29000),
  };
}

/**
 * Makes sure nobody can still pay on the venue's last checkout page, and locks
 * the venue's billing until the transaction ends. Returns the subscription id
 * if that page was paid and we have not heard from Stripe yet.
 */
export async function closeOpenCheckout(tx: Queryable, stripe: StripeGateway, venueId: string): Promise<string | null> {
  const { rows } = await tx.query<{ stripe_checkout_id: string | null }>(
    `select stripe_checkout_id from venue_billing where restaurant_id = $1 for update`,
    [venueId],
  );
  const checkoutId = rows[0]?.stripe_checkout_id;
  const paid = checkoutId ? await stripe.closeCheckout(checkoutId) : null;
  if (!paid) return null;
  const known = await tx.query(`select 1 from venue_subscriptions where stripe_subscription_id = $1`, [paid]);
  return known.rowCount ? null : paid;
}

const uuidOrNull = (v: string | null) => (z.uuid().safeParse(v).success ? v : null);

// Syncs run one after another: each holds a database connection while Stripe
// answers, and Stripe sends several events for one payment at once.
let syncQueue: Promise<unknown> = Promise.resolve();

/**
 * Copies a subscription's current state from Stripe. Webhooks arrive late,
 * twice or out of order, so they only say which subscription to look at.
 */
export function syncSubscription(db: Db, stripe: StripeGateway, log: FastifyBaseLogger, subscriptionId: string): Promise<void> {
  const run = syncQueue.then(() => syncNow(db, stripe, log, subscriptionId));
  syncQueue = run.catch(() => undefined);
  return run;
}

async function syncNow(db: Db, stripe: StripeGateway, log: FastifyBaseLogger, subscriptionId: string): Promise<void> {
  await withTransaction(db, async (tx) => {
    // With several API processes: an older answer must not overwrite a newer one.
    await tx.query(`select pg_advisory_xact_lock(hashtextextended($1, 0))`, [subscriptionId]);
    let s = await stripe.getSubscription(subscriptionId);
    const venueId = uuidOrNull(s.venueId);
    const profileId = uuidOrNull(s.profileId);
    const venue = await tx.query(`select 1 from restaurants where id = $1 for no key update`, [venueId]);
    if (!venue.rowCount) {
      log.warn({ subscriptionId }, 'Stripe subscription without a known venue ignored');
      return;
    }
    const { rows } = await tx.query<{ is_new: boolean; payer_left: boolean; has_plan: boolean }>(
      `select subscription_is_live($3, $4, $5)
                and not exists (select 1 from venue_subscriptions where stripe_subscription_id = $6 and activated_at is not null) as is_new,
              not exists (select 1 from venue_owners where restaurant_id = $1 and profile_id = $2) as payer_left,
              exists (select 1 from venue_plans where restaurant_id = $1 and ended_at is null and ends_on >= today_sofia())
                or exists (select 1 from venue_subscriptions where restaurant_id = $1 and stripe_subscription_id <> $6
                             and subscription_is_live(status, current_period_start, current_period_end)) as has_plan`,
      [venueId, profileId, s.status, s.periodStart, s.periodEnd, subscriptionId],
    );
    const { is_new, payer_left, has_plan } = rows[0]!;
    if (is_new && (payer_left || has_plan)) {
      // Paid on a page opened before the payer left, or before the venue got
      // its plan another way. Refund first: if a step fails, the webhook is
      // repeated and starts over here.
      await stripe.refundSubscription(subscriptionId);
      await stripe.cancelSubscription(subscriptionId, 'now');
      log.warn({ subscriptionId, venueId, payer_left, has_plan }, 'Stripe subscription refunded and cancelled');
      s = await stripe.getSubscription(subscriptionId);
    }
    await tx.query(
      `insert into venue_subscriptions as vs (restaurant_id, profile_id, stripe_subscription_id, stripe_customer_id,
              status, billing_interval, current_period_start, current_period_end, cancel_at_period_end, activated_at)
       values ($1, (select id from profiles where id = $2), $3, $4, $5, $6, $7, $8, $9,
               case when subscription_is_live($5, $7, $8) then now() end)
       on conflict (stripe_subscription_id) do update set
         stripe_customer_id = excluded.stripe_customer_id, status = excluded.status,
         billing_interval = excluded.billing_interval, current_period_start = excluded.current_period_start,
         current_period_end = excluded.current_period_end, cancel_at_period_end = excluded.cancel_at_period_end,
         activated_at = coalesce(vs.activated_at, excluded.activated_at)`,
      [venueId, profileId, s.id, s.customerId, s.status, s.interval, s.periodStart, s.periodEnd, s.cancelAtPeriodEnd],
    );
  });
}

/**
 * Stops charging people who no longer own the venue (removed, or deleted their
 * account). What they paid for runs to its end; an unpaid renewal is dropped.
 * Runs when an owner leaves, and daily in case Stripe could not be reached.
 */
export async function cancelAbandonedSubscriptions(db: Db, stripe: StripeGateway | null, log: FastifyBaseLogger): Promise<void> {
  const { rows } = await db.query<{ id: string; paid: boolean }>(
    `select vs.stripe_subscription_id as id, vs.status in ('active', 'trialing') as paid
       from venue_subscriptions vs
      where vs.status not in ('canceled', 'incomplete_expired')
        and not (vs.cancel_at_period_end and vs.status in ('active', 'trialing'))
        and not exists (select 1 from venue_owners vo
                         where vo.restaurant_id = vs.restaurant_id and vo.profile_id = vs.profile_id)`,
  );
  for (const s of rows) {
    if (!stripe) {
      log.error({ subscriptionId: s.id }, 'Stripe is not configured; cancel this subscription by hand');
      continue;
    }
    try {
      await stripe.cancelSubscription(s.id, s.paid ? 'period_end' : 'now');
      log.info({ subscriptionId: s.id }, 'Stripe subscription cancelled, its owner left the venue');
      await syncSubscription(db, stripe, log, s.id);
    } catch (err) {
      log.error({ err, subscriptionId: s.id }, 'could not cancel a Stripe subscription; trying again within a day');
    }
  }
}

/** Retention: company details of closed invoice requests. The invoices themselves are kept outside the app. */
export async function purgeInvoiceRequests(db: Db): Promise<number> {
  const days = await setting(db, 'invoice_request_retention_days', 90);
  const { rowCount } = await db.query(
    `delete from invoice_requests where closed_at < now() - make_interval(days => $1)`,
    [days],
  );
  return rowCount ?? 0;
}
