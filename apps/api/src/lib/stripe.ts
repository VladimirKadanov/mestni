import Stripe from 'stripe';
import type { StripeConfig } from '../config.js';

// The few Stripe calls the API makes, behind an interface so tests need no
// network. Card details only ever go to Stripe's own pages.

export type BillingInterval = 'month' | 'year';

export interface SubscriptionState {
  id: string;
  customerId: string;
  status: string;
  interval: BillingInterval;
  periodStart: Date;
  periodEnd: Date;
  cancelAtPeriodEnd: boolean;
  /** From the metadata set at checkout; null for subscriptions made elsewhere. */
  venueId: string | null;
  profileId: string | null;
}

export interface CheckoutInput {
  venueId: string;
  profileId: string;
  email: string;
  /** The person's Stripe customer from an earlier subscription. */
  customerId: string | null;
  interval: BillingInterval;
  amountCents: number;
  locale: 'bg' | 'en';
  successUrl: string;
  cancelUrl: string;
}

export interface StripeGateway {
  createCheckout(input: CheckoutInput): Promise<{ id: string; url: string }>;
  /** Makes sure nobody can pay on this checkout page any more; the subscription id if someone already did. */
  closeCheckout(id: string): Promise<string | null>;
  createPortal(customerId: string, locale: 'bg' | 'en', returnUrl: string): Promise<string>;
  getSubscription(id: string): Promise<SubscriptionState>;
  cancelSubscription(id: string, when: 'now' | 'period_end'): Promise<void>;
  /** Pays back everything paid for a new subscription. Safe to repeat. */
  refundSubscription(id: string): Promise<void>;
  /** The subscription a webhook is about (null: not relevant). Throws when the signature is wrong. */
  readWebhook(payload: Buffer, signature: string): Promise<string | null>;
}

const idOf = (v: string | { id: string } | null | undefined): string | null =>
  typeof v === 'string' ? v : (v?.id ?? null);

export function createStripeGateway(cfg: StripeConfig): StripeGateway {
  const stripe = new Stripe(cfg.secretKey, { maxNetworkRetries: 2, timeout: 10_000 });
  return {
    async createCheckout(i) {
      const metadata = { venue_id: i.venueId, profile_id: i.profileId };
      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: 'eur',
              product: cfg.productId,
              unit_amount: i.amountCents,
              recurring: { interval: i.interval },
            },
          },
        ],
        ...(i.customerId
          ? { customer: i.customerId, customer_update: { name: 'auto', address: 'auto' } }
          : { customer_email: i.email }),
        // A company buys this: its address and VAT number go on the invoice.
        billing_address_collection: 'required',
        tax_id_collection: { enabled: true },
        ...(cfg.automaticTax ? { automatic_tax: { enabled: true } } : {}),
        locale: i.locale,
        metadata,
        subscription_data: { metadata },
        success_url: i.successUrl,
        cancel_url: i.cancelUrl,
        expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
      });
      if (!session.url) throw new Error('Stripe returned a checkout session without a URL');
      return { id: session.id, url: session.url };
    },

    async closeCheckout(id) {
      let session = await stripe.checkout.sessions.retrieve(id);
      if (session.status === 'open') {
        try {
          session = await stripe.checkout.sessions.expire(id);
        } catch (err) {
          // Paid or expired in the meantime; anything else is a real failure.
          session = await stripe.checkout.sessions.retrieve(id);
          if (session.status === 'open') throw err;
        }
      }
      return session.status === 'complete' ? idOf(session.subscription) : null;
    },

    async createPortal(customerId, locale, returnUrl) {
      const session = await stripe.billingPortal.sessions.create({ customer: customerId, locale, return_url: returnUrl });
      return session.url;
    },

    async getSubscription(id) {
      const s = await stripe.subscriptions.retrieve(id);
      const item = s.items.data[0];
      if (!item) throw new Error(`Stripe subscription ${id} has no items`);
      return {
        id: s.id,
        customerId: idOf(s.customer)!,
        status: s.status,
        interval: item.price.recurring?.interval === 'year' ? 'year' : 'month',
        periodStart: new Date(item.current_period_start * 1000),
        periodEnd: new Date(item.current_period_end * 1000),
        // The billing portal can set either, depending on the billing mode.
        cancelAtPeriodEnd: s.cancel_at_period_end || s.cancel_at !== null,
        venueId: s.metadata.venue_id ?? null,
        profileId: s.metadata.profile_id ?? null,
      };
    },

    async cancelSubscription(id, when) {
      if (when === 'now') await stripe.subscriptions.cancel(id);
      else await stripe.subscriptions.update(id, { cancel_at_period_end: true });
    },

    async refundSubscription(id) {
      for await (const invoice of stripe.invoices.list({ subscription: id, status: 'paid' })) {
        for await (const p of stripe.invoicePayments.list({ invoice: invoice.id!, status: 'paid' })) {
          const paymentIntent = idOf(p.payment.payment_intent);
          if (!paymentIntent) continue;
          try {
            await stripe.refunds.create(
              { payment_intent: paymentIntent, reason: 'duplicate' },
              { idempotencyKey: `refund-${paymentIntent}` },
            );
          } catch (err) {
            if (!(err instanceof Stripe.errors.StripeError && err.code === 'charge_already_refunded')) throw err;
          }
        }
      }
    },

    async readWebhook(payload, signature) {
      const event = stripe.webhooks.constructEvent(payload, signature, cfg.webhookSecret);
      switch (event.type) {
        case 'checkout.session.completed':
          return idOf(event.data.object.subscription);
        case 'customer.subscription.created':
        case 'customer.subscription.updated':
        case 'customer.subscription.deleted':
          return event.data.object.id;
        case 'invoice.paid':
        case 'invoice.payment_failed':
          return idOf(event.data.object.parent?.subscription_details?.subscription);
        default:
          return null;
      }
    },
  };
}
