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

/**
 * Copies a subscription's current state from Stripe. Webhooks arrive late,
 * twice or out of order, so they only say which subscription to look at. The
 * lock keeps an older answer from overwriting a newer one.
 */
export async function syncSubscription(db: Db, stripe: StripeGateway, log: FastifyBaseLogger, subscriptionId: string) {
  const abandoned = await withTransaction(db, async (tx) => {
    await tx.query(`select pg_advisory_xact_lock(hashtextextended($1, 0))`, [subscriptionId]);
    const s = await stripe.getSubscription(subscriptionId);
    const venueId = uuidOrNull(s.venueId);
    const venue = await tx.query<{ is_claimed: boolean }>(`select is_claimed from restaurants where id = $1`, [venueId]);
    if (!venue.rows[0]) {
      log.warn({ subscriptionId }, 'Stripe subscription without a known venue ignored');
      return false;
    }
    const { rows } = await tx.query<{ live: boolean; others: number }>(
      `insert into venue_subscriptions as vs (restaurant_id, profile_id, stripe_subscription_id, stripe_customer_id,
              status, billing_interval, current_period_start, current_period_end, cancel_at_period_end)
       values ($1, (select id from profiles where id = $2), $3, $4, $5, $6, $7, $8, $9)
       on conflict (stripe_subscription_id) do update set
         stripe_customer_id = excluded.stripe_customer_id, status = excluded.status,
         billing_interval = excluded.billing_interval, current_period_start = excluded.current_period_start,
         current_period_end = excluded.current_period_end, cancel_at_period_end = excluded.cancel_at_period_end
       returning subscription_is_live(status, current_period_start, current_period_end) as live,
         (select count(*)::int from venue_subscriptions o
           where o.restaurant_id = vs.restaurant_id and o.id <> vs.id
             and subscription_is_live(o.status, o.current_period_start, o.current_period_end)) as others`,
      [venueId, uuidOrNull(s.profileId), s.id, s.customerId, s.status, s.interval, s.periodStart, s.periodEnd, s.cancelAtPeriodEnd],
    );
    if (rows[0]!.live && rows[0]!.others > 0) {
      log.error({ subscriptionId, venueId }, 'venue has two live Stripe subscriptions; refund and cancel one by hand');
    }
    return rows[0]!.live && !venue.rows[0].is_claimed;
  });
  // Paid after the last owner left: nobody could use the plan or cancel it.
  if (abandoned) await cancelSubscription(db, stripe, log, subscriptionId, 'now');
}

async function cancelSubscription(
  db: Db,
  stripe: StripeGateway,
  log: FastifyBaseLogger,
  subscriptionId: string,
  when: 'now' | 'period_end',
) {
  try {
    await stripe.cancelSubscription(subscriptionId, when);
    log.info({ subscriptionId, when }, 'Stripe subscription cancelled, its owner left the venue');
  } catch (err) {
    log.error({ err, subscriptionId }, 'could not cancel a Stripe subscription; cancel it by hand');
    return;
  }
  // The webhook follows anyway; this only makes it immediate.
  await syncSubscription(db, stripe, log, subscriptionId).catch((err: unknown) =>
    log.error({ err, subscriptionId }, 'subscription sync after cancelling failed'),
  );
}

/**
 * After an owner is gone (removed, or deleted their account), so their card
 * isn't charged again: subscriptions of venues without an owner end now, the
 * leaver's own ones at venues with other owners at the end of the paid period.
 */
export async function cancelAbandonedSubscriptions(
  db: Db,
  stripe: StripeGateway | null,
  log: FastifyBaseLogger,
  venueIds: string[],
  leaverId: string,
) {
  if (venueIds.length === 0) return;
  const { rows } = await db.query<{ id: string; owned: boolean; ending: boolean }>(
    `select vs.stripe_subscription_id as id, vs.cancel_at_period_end as ending,
            exists (select 1 from venue_owners vo where vo.restaurant_id = vs.restaurant_id) as owned
       from venue_subscriptions vs
      where vs.restaurant_id = any($1::uuid[]) and vs.status not in ('canceled', 'incomplete_expired')
        and (vs.profile_id is null or vs.profile_id = $2
             or not exists (select 1 from venue_owners vo where vo.restaurant_id = vs.restaurant_id))`,
    [venueIds, leaverId],
  );
  for (const s of rows) {
    if (s.owned && s.ending) continue;
    if (!stripe) log.error({ subscriptionId: s.id }, 'Stripe is not configured; cancel this subscription by hand');
    else await cancelSubscription(db, stripe, log, s.id, s.owned ? 'period_end' : 'now');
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
