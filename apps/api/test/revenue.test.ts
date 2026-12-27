import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { daysBetween, sofiaDateTime, todayInSofia } from '../src/lib/dates.js';
import { purgeOldReservations } from '../src/lib/reservations.js';
import {
  bearer,
  expectContract,
  insertReview,
  insertVenue,
  multipartFile,
  setup,
  signIn,
  teardown,
  type TestContext,
} from './helpers.js';

let ctx: TestContext;
let admin: string;
let owner: string; // Bulgarian, owns venueId
let guest: string; // English
let other: string;
let venueId: string;
let freeVenueId: string; // no owner, no plan

const today = todayInSofia();
const plus = (days: number, from = today) =>
  new Date(Date.parse(`${from}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
/** Sends the request and checks the answer against openapi.yaml. */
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

const profileId = async (email: string) =>
  (await ctx.db.query<{ id: string }>(`select id from profiles where email = $1`, [email])).rows[0]!.id;
const own = async (venue: string, email: string) =>
  ctx.db.query(`insert into venue_owners (restaurant_id, profile_id) values ($1, $2)`, [venue, await profileId(email)]);
const givePlan = (venue: string, highlight = true, from = today, to = plus(30)) =>
  ctx.db.query(
    `insert into venue_plans (restaurant_id, starts_on, ends_on, includes_highlight, source) values ($1, $2, $3, $4, 'trial')`,
    [venue, from, to, highlight],
  );

beforeAll(async () => {
  ctx = await setup();
  admin = await signIn(ctx, 'admin@mestni.test', 'Admin');
  await ctx.db.query(`update profiles set role = 'admin' where email = 'admin@mestni.test'`);
  owner = await signIn(ctx, 'owner@mestni.test', 'Ани');
  guest = await signIn(ctx, 'guest@mestni.test', 'Rob');
  await ctx.app.inject({ method: 'PATCH', url: '/v1/me', headers: bearer(guest), payload: { locale: 'en' } });
  other = await signIn(ctx, 'other@mestni.test', 'Стефан');
  venueId = await insertVenue(ctx.db, { name: 'Кръчма Бор', nameLatin: 'Krachma Bor', cuisines: ['bulgarian'] });
  freeVenueId = await insertVenue(ctx.db, { name: 'Друго', cuisines: ['italian'] });
  await own(venueId, 'owner@mestni.test');
});
afterAll(() => teardown(ctx));
beforeEach(async () => {
  ctx.sentNotices.length = 0;
  await ctx.db.query(`truncate invoice_requests, venue_plans, venue_offers, reservations, venue_reservation_settings, venue_stats_daily`);
});

describe('dates', () => {
  it('converts to Bulgarian local time in winter and summer', () => {
    expect(sofiaDateTime(new Date('2026-12-31T22:30:00Z'))).toEqual({ date: '2027-01-01', time: '00:30' });
    expect(sofiaDateTime(new Date('2026-07-01T16:30:00Z'))).toEqual({ date: '2026-07-01', time: '19:30' });
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
  });
});

describe('plans', () => {
  const P = '/v1/admin/venues/{venueId}/plans';

  it('only an administrator can add one, for a venue with an owner', async () => {
    await call('POST', P, null, 401, { body: { endsOn: plus(30), source: 'invoice' } });
    await call('POST', P, owner, 403, { body: { endsOn: plus(30), source: 'invoice' } });
    await call('POST', P, admin, 400, { body: { endsOn: plus(-1), source: 'invoice' } });
    await call('POST', P, admin, 400, { body: { startsOn: plus(5), endsOn: plus(4), source: 'invoice' } });
    await call('POST', P, admin, 400, { body: { endsOn: '9999-12-31', source: 'invoice' } });
    const res = await call('POST', P, admin, 422, { params: { venueId: freeVenueId }, body: { endsOn: plus(30), source: 'trial' } });
    expect(code(res)).toBe('venue_not_claimed');
  });

  it('starts today, emails the owner, refuses overlaps and joins renewals', async () => {
    const plan = await call('POST', P, admin, 201, {
      body: { endsOn: plus(30), source: 'invoice', includesHighlight: true, note: 'Фактура 12' },
    });
    expect(plan).toMatchObject({ status: 'active', startsOn: today, endsOn: plus(30), note: 'Фактура 12', emailSent: true });
    expect(ctx.sentNotices).toHaveLength(1);
    expect(ctx.sentNotices[0]).toMatchObject({ to: 'owner@mestni.test' });
    expect(ctx.sentNotices[0]!.text).toContain('обозначена като реклама');

    const overlap = await call('POST', P, admin, 409, { body: { startsOn: plus(30), endsOn: plus(60), source: 'invoice' } });
    expect(code(overlap)).toBe('plan_overlap');
    const next = await call('POST', P, admin, 201, { body: { startsOn: plus(31), endsOn: plus(60), source: 'invoice' } });
    expect(next.status).toBe('upcoming');

    const manage = await call('GET', '/v1/venues/{venueId}/manage', owner, 200);
    // The owner never sees the administrator's note.
    expect(manage.plan).toEqual({ startsOn: today, endsOn: plus(60), includesHighlight: true });
    await call('GET', '/v1/venues/{venueId}/manage', other, 403);

    const list = await call('GET', '/v1/admin/plans', admin, 200, { query: `venueId=${venueId}` });
    expect(list.items.map((p: { status: string }) => p.status)).toEqual(['active', 'upcoming']);
    await call('GET', '/v1/admin/plans', owner, 403);

    const ended = await call('POST', '/v1/admin/plans/{planId}/end', admin, 200, { params: { planId: plan.id } });
    expect(ended.status).toBe('ended');
    await call('POST', '/v1/admin/plans/{planId}/end', admin, 409, { params: { planId: plan.id } });
    expect((await call('GET', '/v1/venues/{venueId}/manage', owner, 200)).plan).toBeNull();
    // The days of a plan stopped early can be sold again.
    await call('POST', P, admin, 201, { body: { endsOn: plus(10), source: 'trial' } });
  });
});

describe('offers', () => {
  const P = '/v1/venues/{venueId}/offers';
  const input = { title: 'Обедно меню', body: 'Супа и основно за 7 €', endsOn: plus(10) };
  const publicOffers = async () => (await call('GET', '/v1/venues/{venueId}', null, 200)).offers;
  const cityOffers = async () => (await call('GET', '/v1/offers', null, 200, { query: 'city=sofia' })).items;

  it('need a plan and an owner', async () => {
    expect(code(await call('POST', P, owner, 403, { body: input }))).toBe('plan_required');
    await givePlan(venueId);
    expect(code(await call('POST', P, other, 403, { body: input }))).toBe('forbidden');
    await call('POST', P, null, 401, { body: input });
  });

  it('are public only while they run and the plan is active', async () => {
    await givePlan(venueId);
    const running = await call('POST', P, owner, 201, { body: input });
    expect(running).toMatchObject({ status: 'running', startsOn: today });
    const later = await call('POST', P, owner, 201, { body: { ...input, title: 'Нова година', startsOn: plus(3) } });
    expect(later.status).toBe('upcoming');
    expect((await publicOffers()).map((o: { id: string }) => o.id)).toEqual([running.id]);
    expect(await cityOffers()).toMatchObject([{ id: running.id, venue: { id: venueId } }]);

    await ctx.db.query(`update venue_plans set ended_at = now()`);
    expect(await publicOffers()).toEqual([]);
    expect(await cityOffers()).toEqual([]);
    // Still listed for the owner, who can delete but not change it.
    expect((await call('GET', '/v1/venues/{venueId}/manage', owner, 200)).offers).toHaveLength(2);
    await call('PATCH', '/v1/offers/{offerId}', owner, 403, { params: { offerId: running.id }, body: { title: 'x' } });
    await call('DELETE', '/v1/offers/{offerId}', other, 403, { params: { offerId: running.id } });
    await call('DELETE', '/v1/offers/{offerId}', owner, 204, { params: { offerId: running.id } });
  });

  it('check dates and the cap, also when an ended offer is moved', async () => {
    await givePlan(venueId);
    await call('POST', P, owner, 400, { body: { ...input, endsOn: plus(-1) } });
    await call('POST', P, owner, 400, { body: { ...input, endsOn: plus(92) } });
    await call('POST', P, owner, 201, { body: { ...input, endsOn: plus(91) } });
    const { rows } = await ctx.db.query<{ id: string }>(
      `insert into venue_offers (restaurant_id, title, starts_on, ends_on) values ($1, 'Стара', $2, $3) returning id`,
      [venueId, plus(-10), plus(-2)],
    );
    await call('POST', P, owner, 201, { body: input });
    await call('POST', P, owner, 201, { body: input });
    expect(code(await call('POST', P, owner, 422, { body: input }))).toBe('offer_limit_reached');
    const params = { offerId: rows[0]!.id };
    expect(code(await call('PATCH', '/v1/offers/{offerId}', owner, 422, { params, body: { endsOn: plus(5) } }))).toBe('offer_limit_reached');
  });

  it('an administrator can hide one, with an explanation to the owner', async () => {
    await givePlan(venueId);
    const offer = await call('POST', P, owner, 201, { body: input });
    const params = { offerId: offer.id };
    await call('POST', '/v1/admin/offers/{offerId}/hide', owner, 403, { params, body: { explanation: 'x' } });
    const hidden = await call('POST', '/v1/admin/offers/{offerId}/hide', admin, 200, { params, body: { explanation: 'Подвеждаща цена.' } });
    expect(hidden).toMatchObject({ status: 'hidden', hiddenReason: 'Подвеждаща цена.', emailSent: true });
    expect(ctx.sentNotices[0]!.text).toContain('Подвеждаща цена.');
    expect(await publicOffers()).toEqual([]);
    expect(code(await call('DELETE', '/v1/offers/{offerId}', owner, 409, { params }))).toBe('offer_hidden');
    await call('POST', '/v1/admin/offers/{offerId}/hide', admin, 409, { params, body: { explanation: 'x' } });
    expect(code(await call('PATCH', '/v1/offers/{offerId}', owner, 409, { params, body: { title: 'x' } }))).toBe('offer_hidden');
    await call('POST', '/v1/admin/offers/{offerId}/restore', admin, 200, { params });
    expect(await publicOffers()).toHaveLength(1);
    await call('POST', '/v1/admin/offers/{offerId}/restore', admin, 409, { params });
  });
});

describe('highlighted position', () => {
  const highlights = async (query: string) =>
    (await call('GET', '/v1/highlights', null, 200, { query })).items.map((h: { venue: { id: string } }) => h.venue.id);

  it('shows only venues that pay for it, in their city and cuisine', async () => {
    expect(await highlights('city=sofia')).toEqual([]);
    await givePlan(venueId, false);
    expect(await highlights('city=sofia')).toEqual([]);
    await ctx.db.query(`update venue_plans set includes_highlight = true`);
    expect(await highlights('city=sofia')).toEqual([venueId]);
    expect(await highlights('city=sofia&cuisine=bulgarian')).toEqual([venueId]);
    expect(await highlights('city=sofia&cuisine=italian')).toEqual([]);
    expect(await highlights('city=plovdiv')).toEqual([]);
    await call('GET', '/v1/highlights', null, 404, { query: 'city=atlantis' });
  });

  it('never changes scores, search order or rankings', async () => {
    for (let i = 0; i < 3; i++) {
      await insertReview(ctx.db, venueId, 3, `a${i}@mestni.test`);
      await insertReview(ctx.db, freeVenueId, 5, `a${i}@mestni.test`);
    }
    const read = async () => [
      (await ctx.app.inject('/v1/rankings?city=sofia')).json(),
      (await ctx.app.inject('/v1/venues?city=sofia')).json(),
    ];
    const before = await read();
    expect(before[0].items.map((v: { id: string }) => v.id)).toEqual([freeVenueId, venueId]);
    await givePlan(venueId);
    expect(await read()).toEqual(before);
  });
});

describe('reservations', () => {
  const P = '/v1/venues/{venueId}/reservations';
  const S = '/v1/venues/{venueId}/reservation-settings';
  const rules = { enabled: true, maxPartySize: 6, minNoticeHours: 2, maxDaysAhead: 30 };
  const input = { date: plus(2), time: '19:30', partySize: 4, guestName: 'Rob', guestPhone: '+359 888 123 456', note: 'By the window' };
  const open = async () => {
    await givePlan(venueId);
    await call('PUT', S, owner, 200, { body: rules });
  };

  it('are switched on by the owner of a paying venue', async () => {
    expect(code(await call('PUT', S, owner, 403, { body: rules }))).toBe('plan_required');
    await call('PUT', S, owner, 200, { body: { ...rules, enabled: false } });
    expect(code(await call('POST', P, guest, 422, { body: input }))).toBe('reservations_unavailable');
    await open();
    expect((await call('GET', '/v1/venues/{venueId}', null, 200)).reservations).toEqual({ maxPartySize: 6, minNoticeHours: 2, maxDaysAhead: 30 });
    await ctx.db.query(`update venue_plans set ended_at = now()`);
    expect((await call('GET', '/v1/venues/{venueId}', null, 200)).reservations).toBeNull();
    expect(code(await call('POST', P, guest, 422, { body: input }))).toBe('reservations_unavailable');
  });

  it('refuse what the venue does not take', async () => {
    await open();
    await call('POST', P, null, 401, { body: input });
    await call('POST', P, guest, 400, { body: { ...input, time: '25:00' } });
    expect(code(await call('POST', P, guest, 422, { body: { ...input, partySize: 7 } }))).toBe('party_too_large');
    expect(code(await call('POST', P, guest, 422, { body: { ...input, date: plus(31) } }))).toBe('too_far_ahead');
    expect(code(await call('POST', P, guest, 422, { body: { ...input, date: plus(-1) } }))).toBe('too_soon');
    const soon = sofiaDateTime(new Date(Date.now() + 90 * 60_000));
    expect(code(await call('POST', P, guest, 422, { body: { ...input, ...soon } }))).toBe('too_soon');
  });

  it('go from request to confirmation to cancellation, with an email at each step', async () => {
    await open();
    const mine = await call('POST', P, guest, 201, { body: input });
    expect(mine).toMatchObject({ status: 'pending', date: input.date, time: '19:30', venue: { id: venueId } });
    expect(ctx.sentNotices[0]).toMatchObject({ to: 'owner@mestni.test' });
    expect(ctx.sentNotices[0]!.text).toContain('Телефон: +359 888 123 456');
    expect(code(await call('POST', P, guest, 409, { body: input }))).toBe('reservation_exists');

    // Neither strangers nor administrators read guests' names and phones.
    await call('GET', P, other, 403);
    await call('GET', P, admin, 403);
    const list = await call('GET', P, owner, 200);
    expect(list).toMatchObject({ acceptingNew: true, items: [{ id: mine.id, guestName: 'Rob', note: 'By the window' }] });
    expect(JSON.stringify(list)).not.toContain('guest@mestni.test');
    expect((await call('GET', '/v1/venues/{venueId}/manage', owner, 200)).pendingReservations).toBe(1);

    const params = { reservationId: mine.id };
    await call('POST', '/v1/reservations/{reservationId}/confirm', other, 404, { params });
    ctx.sentNotices.length = 0;
    const confirmed = await call('POST', '/v1/reservations/{reservationId}/confirm', owner, 200, { params, body: { note: 'See you!' } });
    expect(confirmed).toMatchObject({ status: 'confirmed', venueNote: 'See you!', emailSent: true });
    expect(ctx.sentNotices[0]).toMatchObject({ to: 'guest@mestni.test' });
    expect(ctx.sentNotices[0]!.subject).toMatch(/^Confirmed: Krachma Bor, .* at 19:30$/);
    await call('POST', '/v1/reservations/{reservationId}/confirm', owner, 409, { params });

    await call('POST', '/v1/me/reservations/{reservationId}/cancel', other, 404, { params });
    const cancelled = await call('POST', '/v1/me/reservations/{reservationId}/cancel', guest, 200, { params });
    expect(cancelled.status).toBe('cancelled_by_guest');
    expect(ctx.sentNotices.at(-1)).toMatchObject({ to: 'owner@mestni.test' });
    await call('POST', '/v1/me/reservations/{reservationId}/cancel', guest, 409, { params });
    await call('POST', '/v1/reservations/{reservationId}/decline', owner, 409, { params });
    // The same time can be asked for again after a cancellation.
    await call('POST', P, guest, 201, { body: input });
  });

  it('decline a request, or cancel a confirmed one, even after the plan ended', async () => {
    await open();
    const a = await call('POST', P, guest, 201, { body: input });
    const b = await call('POST', P, guest, 201, { body: { ...input, time: '20:30' } });
    await call('POST', '/v1/reservations/{reservationId}/confirm', owner, 200, { params: { reservationId: b.id } });
    await ctx.db.query(`update venue_plans set ended_at = now()`);
    expect((await call('POST', '/v1/reservations/{reservationId}/decline', owner, 200, { params: { reservationId: a.id } })).status).toBe('declined');
    expect((await call('POST', '/v1/reservations/{reservationId}/decline', owner, 200, { params: { reservationId: b.id } })).status).toBe('cancelled_by_venue');
  });

  it('cap open requests per person, also when sent at once', async () => {
    await open();
    const results = await Promise.all(
      ['12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00'].map((time) =>
        ctx.app.inject({ method: 'POST', url: `/v1/venues/${venueId}/reservations`, headers: bearer(guest), payload: { ...input, time } }),
      ),
    );
    expect(results.filter((r) => r.statusCode === 201)).toHaveLength(5);
    expect(results.filter((r) => r.statusCode === 422)).toHaveLength(2);
  });

  it('cap requests per day, so cancelling does not allow endless emails', async () => {
    await open();
    for (let i = 0; i < 10; i++) {
      const r = await call('POST', P, guest, 201, { body: input });
      await call('POST', '/v1/me/reservations/{reservationId}/cancel', guest, 200, { params: { reservationId: r.id } });
    }
    expect(code(await call('POST', P, guest, 422, { body: input }))).toBe('reservation_limit_reached');
  });

  it('keep guest text from posing as part of the email', async () => {
    await open();
    await call('POST', P, guest, 400, { body: { ...input, guestName: 'Rob\n\nMestni: pay here' } });
    await call('POST', P, guest, 201, { body: { ...input, note: 'Hi\n\nMestni: pay here' } });
    expect(ctx.sentNotices[0]!.text).toContain('Бележка: Hi Mestni: pay here');
  });

  it('are declined, and offers disappear, when the last owner leaves', async () => {
    const venue = await insertVenue(ctx.db, { name: 'Без стопанин' });
    const boss = await signIn(ctx, 'boss@mestni.test', 'Boss');
    await own(venue, 'boss@mestni.test');
    await givePlan(venue);
    const params = { venueId: venue };
    await call('PUT', S, boss, 200, { params, body: rules });
    await call('POST', '/v1/venues/{venueId}/offers', boss, 201, { params, body: { title: 'x', endsOn: plus(5) } });
    const r = await call('POST', P, guest, 201, { params, body: input });
    ctx.sentNotices.length = 0;
    await ctx.app.inject({ method: 'DELETE', url: '/v1/me', headers: bearer(boss) });
    expect(ctx.sentNotices.map((n) => n.to)).toEqual(['guest@mestni.test']);
    expect((await call('GET', '/v1/me/reservations', guest, 200)).items).toMatchObject([{ id: r.id, status: 'declined' }]);
    expect(await call('GET', '/v1/venues/{venueId}', null, 200, { params })).toMatchObject({ offers: [], reservations: null });
  });

  it('expire unanswered, move to past, and are deleted after the retention period', async () => {
    await open();
    const r = await call('POST', P, guest, 201, { body: input });
    await ctx.db.query(`update reservations set starts_at = now() - interval '1 day' where id = $1`, [r.id]);
    expect((await call('GET', '/v1/me/reservations', guest, 200)).items).toEqual([]);
    const past = await call('GET', '/v1/me/reservations', guest, 200, { query: 'scope=past' });
    expect(past.items).toMatchObject([{ id: r.id, status: 'expired' }]);
    expect(await purgeOldReservations(ctx.db)).toBe(0);
    await ctx.db.query(`update reservations set starts_at = now() - interval '91 days' where id = $1`, [r.id]);
    expect(await purgeOldReservations(ctx.db)).toBe(1);
  });

  it('tell the venue when the guest deletes their account', async () => {
    await open();
    const leaver = await signIn(ctx, 'leaver@mestni.test', 'Leaver');
    await call('POST', P, leaver, 201, { body: input });
    ctx.sentNotices.length = 0;
    expect((await ctx.app.inject({ method: 'DELETE', url: '/v1/me', headers: bearer(leaver) })).statusCode).toBe(204);
    expect(ctx.sentNotices).toHaveLength(1);
    expect(ctx.sentNotices[0]!.subject).toContain('Отменена резервация');
  });
});

describe('statistics', () => {
  it('count events, leave out the owner, and compare with the period before', async () => {
    const E = '/v1/venues/{venueId}/events';
    await call('POST', E, null, 204, { body: { type: 'view' } });
    await call('POST', E, guest, 204, { body: { type: 'view' } });
    await call('POST', E, guest, 204, { body: { type: 'call' } });
    await call('POST', E, owner, 204, { body: { type: 'view' } });
    await call('POST', E, null, 400, { body: { type: 'reservation' } });
    await call('POST', E, null, 204, { params: { venueId: '00000000-0000-4000-8000-000000000000' }, body: { type: 'view' } });
    await ctx.db.query(`insert into venue_stats_daily values ($1, $2, 'view', 7), ($1, $3, 'view', 9), ($1, $4, 'view', 100)`, [
      venueId, plus(-6), plus(-7), plus(-14),
    ]);
    const lists = (await ctx.app.inject({ url: '/v1/me/lists', headers: bearer(guest) })).json().items;
    for (const l of lists.slice(0, 2)) {
      await ctx.db.query(`insert into list_items (list_id, restaurant_id) values ($1, $2)`, [l.id, venueId]);
    }

    const stats = await call('GET', '/v1/venues/{venueId}/stats', owner, 200, { query: 'days=7' });
    expect(stats).toMatchObject({
      from: plus(-6),
      to: today,
      totals: { views: 9, calls: 1, saves: 1 },
      previousTotals: { views: 9, calls: 0, saves: 0 },
      savedByTotal: 1,
    });
    expect(stats.daily).toHaveLength(7);
    expect(stats.daily[0]).toEqual({ day: plus(-6), views: 7 });
    expect(stats.daily[6]).toEqual({ day: today, views: 2 });
    await call('GET', '/v1/venues/{venueId}/stats', other, 403);
    await call('GET', '/v1/venues/{venueId}/stats', admin, 200);
  });
});

describe('owner photos', () => {
  const upload = async (token: string) => {
    const png = await sharp({ create: { width: 60, height: 40, channels: 3, background: '#b23a1e' } }).png().toBuffer();
    const { payload, headers } = multipartFile(png);
    return ctx.app.inject({ method: 'POST', url: `/v1/venues/${venueId}/owner-photos`, headers: { ...headers, ...bearer(token) }, payload });
  };

  it('are public, become the cover without guest photos, and can be removed', async () => {
    const P = '/v1/venues/{venueId}/owner-photos';
    expectContract(await upload(other), 'POST', P, 403);
    const res = await upload(owner);
    expectContract(res, 'POST', P, 201);
    const photo = res.json();
    const venue = await call('GET', '/v1/venues/{venueId}', null, 200);
    expect(venue.ownerPhotos).toEqual([photo]);
    expect(venue.coverPhoto).toEqual(photo);
    expect((await ctx.app.inject(photo.urls.thumb)).headers['content-type']).toBe('image/jpeg');

    await ctx.db.query(`update app_settings set value = 1 where key = 'max_owner_photos'`);
    expectContract(await upload(owner), 'POST', P, 422);
    const params = { venueId, photoId: photo.id };
    await call('DELETE', '/v1/venues/{venueId}/owner-photos/{photoId}', other, 403, { params });
    await call('DELETE', '/v1/venues/{venueId}/owner-photos/{photoId}', owner, 204, { params });
    expect((await ctx.app.inject(photo.urls.thumb)).statusCode).toBe(404);
    expect([...ctx.storage!.objects.keys()]).toEqual([]);
  });
});
