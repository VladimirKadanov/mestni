import Stripe from 'stripe';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cancelAbandonedSubscriptions, purgeInvoiceRequests } from '../src/lib/billing.js';
import { sofiaDateTime } from '../src/lib/dates.js';
import { createStripeGateway, type CheckoutInput, type StripeGateway, type SubscriptionState } from '../src/lib/stripe.js';
import { bearer, expectContract, insertVenue, setup, signIn, teardown, testConfig, type TestContext } from './helpers.js';

const DAY = 86_400_000;

/** Stands in for Stripe: checkout pages, subscriptions, and a webhook "signature" of `ok`. */
class FakeStripe implements StripeGateway {
  checkouts = new Map<string, CheckoutInput & { state: 'open' | 'expired' | 'complete'; subscriptionId: string | null }>();
  subscriptions = new Map<string, SubscriptionState>();
  refunded: string[] = [];
  down = false;
  private n = 0;

  private check() {
    if (this.down) throw new Error('Stripe is down');
  }
  async createCheckout(input: CheckoutInput) {
    this.check();
    const id = `cs_${++this.n}`;
    this.checkouts.set(id, { ...input, state: 'open', subscriptionId: null });
    return { id, url: `https://checkout.stripe.test/${id}` };
  }
  async closeCheckout(id: string) {
    this.check();
    const c = this.checkouts.get(id)!;
    if (c.state === 'open') c.state = 'expired';
    return c.subscriptionId;
  }
  async createPortal(customerId: string, locale: string, returnUrl: string) {
    this.check();
    return `https://billing.stripe.test/${customerId}?locale=${locale}&return=${encodeURIComponent(returnUrl)}`;
  }
  async getSubscription(id: string) {
    this.check();
    return { ...this.subscriptions.get(id)! };
  }
  async cancelSubscription(id: string, when: 'now' | 'period_end') {
    this.check();
    const s = this.subscriptions.get(id)!;
    if (when === 'now') s.status = 'canceled';
    else s.cancelAtPeriodEnd = true;
  }
  async refundSubscription(id: string) {
    this.check();
    this.refunded.push(id);
  }
  async readWebhook(payload: Buffer, signature: string) {
    if (signature !== 'ok' || !Buffer.isBuffer(payload)) throw new Error('bad signature');
    return (JSON.parse(payload.toString()) as { subscription: string | null }).subscription;
  }

  /** The owner pays on the page; returns the new subscription's id. */
  pay(checkoutId: string): string {
    const c = this.checkouts.get(checkoutId)!;
    if (c.state !== 'open') throw new Error('checkout is closed');
    const id = `sub_${++this.n}`;
    c.state = 'complete';
    c.subscriptionId = id;
    this.subscriptions.set(id, {
      id,
      customerId: c.customerId ?? `cus_${this.n}`,
      status: 'active',
      interval: c.interval,
      periodStart: new Date(),
      periodEnd: new Date(Date.now() + 30 * DAY),
      cancelAtPeriodEnd: false,
      venueId: c.venueId,
      profileId: c.profileId,
    });
    return id;
  }
}

let ctx: TestContext;
let stripe: FakeStripe;
let admin: string;
let owner: string;
let second: string;
let stranger: string;
let venueId: string;

type Method = 'GET' | 'POST' | 'DELETE';
async function call(method: Method, path: string, token: string | null, status: number, opts: { params?: Record<string, string>; query?: string; body?: object } = {}) {
  let url = path;
  for (const [k, v] of Object.entries(opts.params ?? { venueId })) url = url.replace(`{${k}}`, v);
  const res = await ctx.app.inject({
    method,
    url: url + (opts.query ? `?${opts.query}` : ''),
    headers: token ? bearer(token) : {},
    ...(opts.body ? { payload: opts.body } : {}),
  });
  expect(res.statusCode, res.body).toBe(status);
  expectContract(res, method, path, status);
  return res.body ? res.json() : null;
}
const code = (body: { error: { code: string } }) => body.error.code;

const CHECKOUT = '/v1/venues/{venueId}/billing/checkout';
const PORTAL = '/v1/venues/{venueId}/billing/portal';
const INVOICE = '/v1/venues/{venueId}/billing/invoice-request';
const SUBSCRIPTION = '/v1/venues/{venueId}/subscription';

const checkout = async (token = owner, body: object = { interval: 'month' }) =>
  ((await call('POST', CHECKOUT, token, 200, { body })).url as string).split('/').pop()!;
const webhook = (subscription: string | null, signature = 'ok') =>
  ctx.app.inject({
    method: 'POST',
    url: '/v1/webhooks/stripe',
    headers: { 'content-type': 'application/json', 'stripe-signature': signature },
    payload: JSON.stringify({ subscription }),
  });
async function subscribe(token = owner) {
  const id = stripe.pay(await checkout(token));
  expect((await webhook(id)).statusCode).toBe(204);
  return id;
}
const state = (token = owner) => call('GET', SUBSCRIPTION, token, 200);
const profileId = async (email: string) =>
  (await ctx.db.query<{ id: string }>(`select id from profiles where email = $1`, [email])).rows[0]!.id;
const own = async (email: string) =>
  ctx.db.query(`insert into venue_owners (restaurant_id, profile_id) values ($1, $2) on conflict do nothing`, [venueId, await profileId(email)]);
const invoice = {
  companyName: 'Бор ЕООД',
  eik: '123456789',
  vatNumber: 'bg123456789',
  address: 'София, ул. Шишман 1',
  email: 'office@bor.test',
  interval: 'year',
};
const inDays = (n: number) => sofiaDateTime(new Date(Date.now() + n * DAY)).date;

beforeAll(async () => {
  stripe = new FakeStripe();
  ctx = await setup({ stripe, env: { WEB_BASE_URL: 'https://mestni.test/' } });
  admin = await signIn(ctx, 'admin@mestni.test', 'Admin');
  await ctx.db.query(`update profiles set role = 'admin' where email = 'admin@mestni.test'`);
  owner = await signIn(ctx, 'owner@mestni.test', 'Ани');
  second = await signIn(ctx, 'second@mestni.test', 'Боби');
  stranger = await signIn(ctx, 'stranger@mestni.test', 'Стефан');
  venueId = await insertVenue(ctx.db, { name: 'Кръчма Бор', nameLatin: 'Krachma Bor' });
});
afterAll(() => teardown(ctx));
beforeEach(async () => {
  stripe.down = false;
  stripe.checkouts.clear();
  stripe.subscriptions.clear();
  stripe.refunded = [];
  await ctx.db.query(`truncate venue_plans, venue_subscriptions, venue_billing, invoice_requests cascade`);
  await ctx.db.query(`delete from venue_owners`);
  await own('owner@mestni.test');
  ctx.sentNotices.length = 0;
});

describe('paying by card', () => {
  it('goes from checkout to an active plan that unlocks everything', async () => {
    expect(await call('GET', '/v1/plans', null, 200)).toEqual({
      currency: 'EUR',
      cardPayments: true,
      prices: [
        { interval: 'month', amountCents: 2900 },
        { interval: 'year', amountCents: 29000 },
      ],
    });
    expect(await state()).toMatchObject({ plan: null, source: null, status: 'none', canManageBilling: false });

    const page = await checkout(owner, { interval: 'year', locale: 'en' });
    expect(stripe.checkouts.get(page)).toMatchObject({
      venueId,
      email: 'owner@mestni.test',
      amountCents: 29000,
      successUrl: `https://mestni.test/en/business/venues/${venueId}/plan?checkout=success`,
      cancelUrl: `https://mestni.test/en/business/venues/${venueId}/plan?checkout=cancelled`,
    });
    // Coming back from Stripe proves nothing; only the webhook does.
    expect((await state()).status).toBe('none');
    await webhook(stripe.pay(page));

    expect(await state()).toMatchObject({
      plan: { startsOn: inDays(0), includesHighlight: true },
      source: 'card',
      status: 'active',
      interval: 'year',
      cancelAtPeriodEnd: false,
      canManageBilling: true,
    });
    expect((await call('GET', '/v1/venues/{venueId}/manage', owner, 200)).plan).not.toBeNull();
    const highlights = await call('GET', '/v1/highlights', null, 200, { query: 'city=sofia' });
    expect(highlights.items).toHaveLength(1);
  });

  it('is only for owners', async () => {
    const body = { interval: 'month' };
    await call('POST', CHECKOUT, null, 401, { body });
    await call('POST', CHECKOUT, stranger, 403, { body });
    await call('POST', CHECKOUT, admin, 403, { body });
    await call('GET', SUBSCRIPTION, stranger, 403);
    await state(admin);
    await call('POST', CHECKOUT, owner, 400, { body: { interval: 'week' } });
  });

  it('never lets a venue subscribe twice', async () => {
    await own('second@mestni.test');
    const first = await checkout();
    const latest = await checkout(second);
    expect(() => stripe.pay(first)).toThrow('closed');

    // Paid, but the webhook is late: another attempt finds out and stops.
    stripe.pay(latest);
    expect(code(await call('POST', CHECKOUT, owner, 409, { body: { interval: 'month' } }))).toBe('plan_active');
    expect((await state()).status).toBe('active');
    expect(code(await call('POST', CHECKOUT, second, 409, { body: { interval: 'month' } }))).toBe('plan_active');
    expect(code(await call('POST', INVOICE, owner, 409, { body: invoice }))).toBe('plan_active');
    expect(code(await call('POST', '/v1/admin/venues/{venueId}/plans', admin, 409, { body: { endsOn: inDays(60), source: 'invoice' } }))).toBe('plan_overlap');
  });

  it('closes an open checkout page when the plan is switched on by invoice', async () => {
    const page = await checkout();
    await call('POST', '/v1/admin/venues/{venueId}/plans', admin, 201, { body: { endsOn: inDays(30), source: 'invoice' } });
    expect(() => stripe.pay(page)).toThrow('closed');
    expect(code(await call('POST', CHECKOUT, owner, 409, { body: { interval: 'month' } }))).toBe('plan_active');
  });

  it('refunds a second payment for the same venue', async () => {
    const first = await checkout();
    const lost = await stripe.createCheckout({ ...stripe.checkouts.get(first)! }); // made at Stripe, never recorded here
    await webhook(stripe.pay(first));
    const extra = stripe.pay(lost.id);
    stripe.subscriptions.get(extra)!.status = 'incomplete'; // the first event comes before the payment
    await webhook(extra);
    expect(stripe.refunded).toEqual([]);
    stripe.subscriptions.get(extra)!.status = 'active';
    await Promise.all([webhook(extra), webhook(extra)]);
    expect(stripe.refunded).toEqual([extra]);
    expect(stripe.subscriptions.get(extra)!.status).toBe('canceled');
    expect((await state()).status).toBe('active');
  });

  it('keeps invoice and card apart', async () => {
    const page = await checkout();
    await call('POST', INVOICE, owner, 201, { body: invoice });
    expect(() => stripe.pay(page)).toThrow('closed');
    expect(code(await call('POST', CHECKOUT, owner, 409, { body: { interval: 'month' } }))).toBe('invoice_request_pending');
    await call('DELETE', INVOICE, owner, 204);
    const id = await subscribe();
    // A cancelled subscription can be followed by an invoiced plan, not overlapped.
    stripe.subscriptions.get(id)!.cancelAtPeriodEnd = true;
    await webhook(id);
    const body = { endsOn: inDays(90), source: 'invoice' };
    await call('POST', '/v1/admin/venues/{venueId}/plans', admin, 409, { body });
    await call('POST', '/v1/admin/venues/{venueId}/plans', admin, 201, { body: { ...body, startsOn: inDays(31) } });
  });

  it('shows a plan that starts on a later day', async () => {
    const plan = (startsOn: string, endsOn: string) =>
      call('POST', '/v1/admin/venues/{venueId}/plans', admin, 201, { body: { startsOn, endsOn, source: 'invoice' } });
    expect((await state()).upcomingPlan).toBeNull();
    await plan(inDays(10), inDays(20));
    expect(await state()).toMatchObject({ plan: null, status: 'none', upcomingPlan: { startsOn: inDays(10), endsOn: inDays(20) } });
    // Its renewal, added early, is part of it.
    await plan(inDays(21), inDays(30));
    expect(await state()).toMatchObject({ upcomingPlan: { startsOn: inDays(10), endsOn: inDays(30) } });
    await plan(inDays(0), inDays(5));
    expect(await state()).toMatchObject({ plan: { endsOn: inDays(5) }, upcomingPlan: { startsOn: inDays(10) } });
    // Without a gap they are one plan.
    await plan(inDays(6), inDays(9));
    expect(await state()).toMatchObject({ plan: { endsOn: inDays(30) }, upcomingPlan: null });
  });

  it('follows failed renewals, cancellation and a new start', async () => {
    const id = await subscribe();
    const sub = stripe.subscriptions.get(id)!;
    sub.status = 'past_due';
    await webhook(id);
    expect(await state()).toMatchObject({ status: 'past_due', source: 'card' });

    // Two weeks later the plan is off, but the card still has to be sorted out in the portal.
    sub.periodStart = new Date(Date.now() - 15 * DAY);
    await webhook(id);
    expect(await state()).toMatchObject({ status: 'past_due', plan: null, canManageBilling: true });
    await call('POST', CHECKOUT, owner, 409, { body: { interval: 'month' } });

    sub.status = 'active';
    sub.cancelAtPeriodEnd = true;
    await webhook(id);
    expect(await state()).toMatchObject({ status: 'active', cancelAtPeriodEnd: true });

    sub.status = 'canceled';
    await webhook(id);
    await webhook(id); // delivered twice
    expect(await state()).toMatchObject({ status: 'canceled', plan: null });

    // The same person keeps their Stripe customer, so their invoices stay together.
    const page = await checkout();
    expect(stripe.checkouts.get(page)!.customerId).toBe(sub.customerId);
  });

  it('opens the billing portal only for the person who subscribed', async () => {
    await own('second@mestni.test');
    expect(code(await call('POST', PORTAL, owner, 409, { body: {} }))).toBe('no_card_subscription');
    await subscribe();
    expect((await state(second)).canManageBilling).toBe(false);
    expect(code(await call('POST', PORTAL, second, 409, { body: {} }))).toBe('no_card_subscription');
    expect((await call('POST', PORTAL, owner, 200, { body: { locale: 'en' } })).url).toContain('locale=en');
    // Also once the venue is no longer listed: they must be able to stop paying.
    await ctx.db.query(`update restaurants set status = 'hidden' where id = $1`, [venueId]);
    await call('POST', PORTAL, owner, 200, { body: {} });
    await state();
    await ctx.db.query(`update restaurants set status = 'active' where id = $1`, [venueId]);
  });

  it('answers 503 when Stripe is down, and 500 to webhooks so Stripe retries', async () => {
    const id = stripe.pay(await checkout());
    stripe.down = true;
    expect(code(await call('POST', CHECKOUT, owner, 503, { body: { interval: 'month' } }))).toBe('card_payments_unavailable');
    expect((await webhook(id)).statusCode).toBe(500);
    stripe.down = false;
    expect((await webhook(id)).statusCode).toBe(204);
    expect((await state()).status).toBe('active');
  });

  it('refuses unsigned webhooks and ignores subscriptions of unknown venues', async () => {
    const id = stripe.pay(await checkout());
    const res = await webhook(id, 'forged');
    expect(res.statusCode).toBe(400);
    expectContract(res, 'POST', '/v1/webhooks/stripe', 400);
    expect((await state()).status).toBe('none');
    expect((await webhook(null)).statusCode).toBe(204);
    stripe.subscriptions.get(id)!.venueId = null;
    expect((await webhook(id)).statusCode).toBe(204);
    expect((await state()).status).toBe('none');
  });
});

describe('when the paying owner leaves', () => {
  const removeOwner = async (email: string) =>
    call('DELETE', '/v1/admin/venues/{venueId}/owners/{profileId}', admin, 204, { params: { venueId, profileId: await profileId(email) } });

  it('drops an unpaid renewal at once', async () => {
    const id = await subscribe();
    stripe.subscriptions.get(id)!.status = 'past_due';
    await webhook(id);
    await removeOwner('owner@mestni.test');
    expect(stripe.subscriptions.get(id)!.status).toBe('canceled');
    expect((await state(admin)).plan).toBeNull();
    expect(stripe.refunded).toEqual([]);
  });

  it('tries again later when Stripe could not be reached', async () => {
    const id = await subscribe();
    stripe.down = true;
    await removeOwner('owner@mestni.test');
    expect(stripe.subscriptions.get(id)!.cancelAtPeriodEnd).toBe(false);
    stripe.down = false;
    await cancelAbandonedSubscriptions(ctx.db, stripe, ctx.app.log);
    expect(stripe.subscriptions.get(id)!.cancelAtPeriodEnd).toBe(true);
  });

  it('ends the subscription with the paid period', async () => {
    await own('second@mestni.test');
    const id = await subscribe();
    await removeOwner('owner@mestni.test');
    expect(stripe.subscriptions.get(id)).toMatchObject({ status: 'active', cancelAtPeriodEnd: true });
    expect(await state(second)).toMatchObject({ status: 'active', cancelAtPeriodEnd: true, canManageBilling: false });
  });

  it('leaves it alone when another owner goes', async () => {
    await own('second@mestni.test');
    const id = await subscribe();
    await removeOwner('second@mestni.test');
    expect(stripe.subscriptions.get(id)).toMatchObject({ status: 'active', cancelAtPeriodEnd: false });
  });

  it('also covers account deletion, and paying after leaving', async () => {
    const leaver = await signIn(ctx, 'leaver@mestni.test', 'Вили');
    await ctx.db.query(`delete from venue_owners`);
    await own('leaver@mestni.test');
    const id = await subscribe(leaver);
    expect((await ctx.app.inject({ method: 'DELETE', url: '/v1/me', headers: bearer(leaver) })).statusCode).toBe(204);
    expect(stripe.subscriptions.get(id)).toMatchObject({ status: 'active', cancelAtPeriodEnd: true });
    await ctx.db.query(`truncate venue_subscriptions, venue_billing`);

    // Still owned by someone else, who never asked for this payment.
    await own('owner@mestni.test');
    await own('second@mestni.test');
    const page = await checkout();
    await removeOwner('owner@mestni.test');
    const late = stripe.pay(page);
    await webhook(late);
    expect(stripe.subscriptions.get(late)!.status).toBe('canceled');
    expect(stripe.refunded).toEqual([late]);
    expect((await state(second)).plan).toBeNull();
  });
});

describe('paying by invoice', () => {
  it('and by card at the same moment: only one goes through', async () => {
    // Stripe takes a while to open the page; the invoice is asked for meanwhile.
    const open = stripe.createCheckout.bind(stripe);
    let invoiced: Promise<{ statusCode: number }> | undefined;
    stripe.createCheckout = async (input) => {
      const url = INVOICE.replace('{venueId}', venueId);
      invoiced = Promise.resolve(ctx.app.inject({ method: 'POST', url, headers: bearer(owner), payload: invoice }));
      await new Promise((r) => setTimeout(r, 150));
      return open(input);
    };
    try {
      const id = await checkout();
      expect((await invoiced!).statusCode).toBe(201);
      expect(stripe.checkouts.get(id)!.state).toBe('expired');
    } finally {
      stripe.createCheckout = open;
    }
  });

  it('goes from request to plan', async () => {
    const request = await call('POST', INVOICE, owner, 201, { body: invoice });
    expect(request).toMatchObject({ vatNumber: 'BG123456789', amountCents: 29000, status: 'open' });
    expect(ctx.sentNotices).toHaveLength(1);
    expect(ctx.sentNotices[0]).toMatchObject({ to: 'contact@mestni.app', subject: 'Заявка за фактура: Кръчма Бор' });
    expect(ctx.sentNotices[0]!.text).toContain('290,00 €');
    expect(code(await call('POST', INVOICE, owner, 409, { body: invoice }))).toBe('invoice_request_pending');
    expect((await state()).invoiceRequest.id).toBe(request.id);

    await call('GET', '/v1/admin/invoice-requests', owner, 403);
    const open = await call('GET', '/v1/admin/invoice-requests', admin, 200);
    expect(open.items).toMatchObject([{ id: request.id, venue: { id: venueId } }]);

    await call('POST', '/v1/admin/venues/{venueId}/plans', admin, 201, {
      body: { endsOn: inDays(364), source: 'invoice', includesHighlight: true, invoiceRequestId: request.id },
    });
    expect(await state()).toMatchObject({ status: 'active', source: 'invoice', invoiceRequest: null, canManageBilling: false });
    expect((await call('GET', '/v1/admin/invoice-requests', admin, 200, { query: 'status=paid' })).items).toHaveLength(1);
  });

  it('creates no plan for a request that is not open', async () => {
    const body = { endsOn: inDays(30), source: 'invoice', invoiceRequestId: '00000000-0000-4000-8000-000000000000' };
    await call('POST', '/v1/admin/venues/{venueId}/plans', admin, 404, { body });
    expect((await state()).plan).toBeNull();
  });

  it('can be withdrawn or dismissed with a reason', async () => {
    await call('POST', INVOICE, owner, 201, { body: invoice });
    await call('DELETE', INVOICE, owner, 204);
    await call('DELETE', INVOICE, owner, 404);
    const { id } = await call('POST', INVOICE, owner, 201, { body: invoice });
    ctx.sentNotices.length = 0;
    const dismiss = '/v1/admin/invoice-requests/{requestId}/dismiss';
    await call('POST', dismiss, admin, 204, { params: { requestId: id }, body: { note: 'Грешен ЕИК' } });
    await call('POST', dismiss, admin, 404, { params: { requestId: id }, body: { note: 'Грешен ЕИК' } });
    expect(ctx.sentNotices).toMatchObject([{ to: 'owner@mestni.test' }]);
    expect(ctx.sentNotices[0]!.text).toContain('Грешен ЕИК');

    expect(await purgeInvoiceRequests(ctx.db)).toBe(0);
    await ctx.db.query(`update invoice_requests set closed_at = now() - interval '91 days'`);
    expect(await purgeInvoiceRequests(ctx.db)).toBe(1);
  });

  it('checks the company details', async () => {
    for (const bad of [{ eik: '12345' }, { companyName: 'Бор\nЕООД' }, { email: 'x' }, { vatNumber: '123' }]) {
      await call('POST', INVOICE, owner, 400, { body: { ...invoice, ...bad } });
    }
    await call('POST', INVOICE, stranger, 403, { body: invoice });
  });
});

describe('Stripe setup', () => {
  const keys = { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_x', STRIPE_PRODUCT_ID: 'prod_x' };

  it('is all or nothing', () => {
    expect(testConfig().stripe).toBeNull();
    expect(() => testConfig({ STRIPE_SECRET_KEY: 'sk_test_x' })).toThrow('STRIPE_WEBHOOK_SECRET');
    expect(() => testConfig(keys)).toThrow('WEB_BASE_URL');
    expect(testConfig({ ...keys, WEB_BASE_URL: 'https://mestni.test' }).stripe).toMatchObject({ productId: 'prod_x' });
  });

  it('checks real signatures and finds the subscription in each event', async () => {
    const gateway = createStripeGateway(testConfig({ ...keys, WEB_BASE_URL: 'https://mestni.test' }).stripe!);
    const sdk = new Stripe('sk_test_x');
    const read = (type: string, object: object, secret = 'whsec_x') => {
      const payload = JSON.stringify({ id: 'evt_1', object: 'event', type, data: { object } });
      return gateway.readWebhook(Buffer.from(payload), sdk.webhooks.generateTestHeaderString({ payload, secret }));
    };
    expect(await read('customer.subscription.updated', { id: 'sub_1' })).toBe('sub_1');
    expect(await read('checkout.session.completed', { subscription: 'sub_2' })).toBe('sub_2');
    expect(await read('invoice.paid', { parent: { subscription_details: { subscription: 'sub_3' } } })).toBe('sub_3');
    expect(await read('invoice.paid', { parent: null })).toBeNull();
    expect(await read('customer.created', { id: 'cus_1' })).toBeNull();
    await expect(read('customer.subscription.updated', { id: 'sub_1' }, 'whsec_other')).rejects.toThrow();
  });
});
