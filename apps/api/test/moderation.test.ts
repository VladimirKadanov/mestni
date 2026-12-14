import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hiddenNotice } from '../src/lib/moderation.js';
import { bearer, expectContract, insertVenue, setup, signIn, teardown, type TestContext } from './helpers.js';

describe('moderation', () => {
  let ctx: TestContext;
  let admin: string;
  let author: string;
  let reporter: string;
  let venueId: string;
  let reviewId: string;

  beforeAll(async () => {
    ctx = await setup();
    admin = await signIn(ctx, 'mod@mestni.test', 'Mod');
    await ctx.db.query(`update profiles set role = 'admin' where email = 'mod@mestni.test'`);
    author = await signIn(ctx, 'author@mestni.test', 'Ани');
    reporter = await signIn(ctx, 'reporter@mestni.test', 'Боби');
    venueId = await insertVenue(ctx.db, { name: 'Кръчма Бор', nameLatin: 'Krachma Bor' });
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/v1/venues/${venueId}/reviews`,
      headers: bearer(author),
      payload: { rating: 5, body: 'Best place, call 0888 123 456 and ask for Ivan', visitedOn: '2026-12-01' },
    });
    reviewId = res.json().id;
    await ctx.app.inject({
      method: 'POST',
      url: `/v1/reviews/${reviewId}/reports`,
      headers: bearer(reporter),
      payload: { reason: 'other', note: 'Phone number of a waiter' },
    });
  });
  afterAll(() => teardown(ctx));

  it('is only for admins', async () => {
    const anon = await ctx.app.inject({ method: 'GET', url: '/v1/admin/reports' });
    expectContract(anon, 'GET', '/v1/admin/reports', 401);
    const user = await ctx.app.inject({ method: 'GET', url: '/v1/admin/reports', headers: bearer(author) });
    expectContract(user, 'GET', '/v1/admin/reports', 403);
    const hide = await ctx.app.inject({
      method: 'POST',
      url: `/v1/admin/reviews/${reviewId}/hide`,
      headers: bearer(reporter),
      payload: { reason: 'personal_data', explanation: 'x' },
    });
    expectContract(hide, 'POST', '/v1/admin/reviews/{reviewId}/hide', 403);
  });

  it('lists open reports with the review', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/v1/admin/reports', headers: bearer(admin) });
    expectContract(res, 'GET', '/v1/admin/reports', 200);
    expect(res.json().items).toHaveLength(1);
    expect(res.json().items[0].review).toMatchObject({ id: reviewId, status: 'published', authorDisplayName: 'Ани' });
  });

  it('rejects a bad reason or an empty explanation', async () => {
    for (const payload of [
      { reason: 'other', explanation: 'x' },
      { reason: 'spam', explanation: '   ' },
    ]) {
      const res = await ctx.app.inject({
        method: 'POST',
        url: `/v1/admin/reviews/${reviewId}/hide`,
        headers: bearer(admin),
        payload,
      });
      expectContract(res, 'POST', '/v1/admin/reviews/{reviewId}/hide', 400);
    }
    expect(ctx.sentNotices).toHaveLength(0);
  });

  it('hides a review, closes its reports and emails the author in Bulgarian', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/v1/admin/reviews/${reviewId}/hide`,
      headers: bearer(admin),
      payload: { reason: 'personal_data', explanation: 'Ревюто съдържа телефона и името на служител.' },
    });
    expectContract(res, 'POST', '/v1/admin/reviews/{reviewId}/hide', 200);
    expect(res.json()).toMatchObject({ reviewId, action: 'hide', reason: 'personal_data', emailSent: true });

    // Gone for others, still in the author's profile.
    const list = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}/reviews` });
    expect(list.json().items).toHaveLength(0);
    const mine = await ctx.app.inject({ method: 'GET', url: '/v1/me/reviews', headers: bearer(author) });
    expect(mine.json().items.map((r: { id: string }) => r.id)).toEqual([reviewId]);

    const { rows } = await ctx.db.query(`select status from reports where review_id = $1`, [reviewId]);
    expect(rows).toEqual([{ status: 'action_taken' }]);
    const action = await ctx.db.query(`select notified_at from moderation_actions where review_id = $1`, [reviewId]);
    expect(action.rows[0].notified_at).toBeInstanceOf(Date);

    expect(ctx.sentNotices).toHaveLength(1);
    const mail = ctx.sentNotices[0]!;
    expect(mail.to).toBe('author@mestni.test');
    expect(mail.subject).toBe('Ревюто ви за Кръчма Бор е скрито');
    expect(mail.text).toContain('Здравейте, Ани,');
    expect(mail.text).toContain('посещение на 1.12.2026 г.');
    expect(mail.text).toContain('раздел 3, правило 6');
    expect(mail.text).toContain('https://vladimirkadanov.github.io/mestni/terms/');
    expect(mail.text).toContain('Ревюто съдържа телефона и името на служител.');
    expect(mail.text).toContain('след сигнал от друг потребител');
    expect(mail.text).toContain('не от автоматизирани средства');
    expect(mail.text).toContain('contact@mestni.app в срок от 6 месеца');
  });

  it('refuses to hide twice', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/v1/admin/reviews/${reviewId}/hide`,
      headers: bearer(admin),
      payload: { reason: 'spam', explanation: 'again' },
    });
    expectContract(res, 'POST', '/v1/admin/reviews/{reviewId}/hide', 409);
    expect(res.json().error.code).toBe('already_hidden');
  });

  it('restores a hidden review and tells the author', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/v1/admin/reviews/${reviewId}/restore`,
      headers: bearer(admin),
      payload: { explanation: 'Махнахте телефона, благодарим.' },
    });
    expectContract(res, 'POST', '/v1/admin/reviews/{reviewId}/restore', 200);
    expect(res.json()).toMatchObject({ action: 'restore', reason: null, emailSent: true });
    const list = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}/reviews` });
    expect(list.json().items).toHaveLength(1);
    expect(ctx.sentNotices.at(-1)!.subject).toBe('Ревюто ви за Кръчма Бор отново се вижда');

    const again = await ctx.app.inject({
      method: 'POST',
      url: `/v1/admin/reviews/${reviewId}/restore`,
      headers: bearer(admin),
      payload: { explanation: 'x' },
    });
    expectContract(again, 'POST', '/v1/admin/reviews/{reviewId}/restore', 409);
  });

  it('keeps the review hidden when the email fails', async () => {
    const original = ctx.sentNotices.push.bind(ctx.sentNotices);
    ctx.sentNotices.push = () => {
      throw new Error('smtp down');
    };
    try {
      const res = await ctx.app.inject({
        method: 'POST',
        url: `/v1/admin/reviews/${reviewId}/hide`,
        headers: bearer(admin),
        payload: { reason: 'spam', explanation: 'Advertising.' },
      });
      expectContract(res, 'POST', '/v1/admin/reviews/{reviewId}/hide', 200);
      expect(res.json().emailSent).toBe(false);
    } finally {
      ctx.sentNotices.push = original;
    }
    const { rows } = await ctx.db.query(`select status from reviews where id = $1`, [reviewId]);
    expect(rows[0].status).toBe('hidden');
  });

  it('keeps the decision when the author deletes the hidden review, and blocks a new one', async () => {
    const del = await ctx.app.inject({ method: 'DELETE', url: `/v1/reviews/${reviewId}`, headers: bearer(author) });
    expect(del.statusCode).toBe(204);
    const { rows } = await ctx.db.query(
      `select action, review_id from moderation_actions m join profiles p on p.id = m.profile_id
        where p.email = 'author@mestni.test' order by m.created_at`,
    );
    expect(rows.map((r) => [r.action, r.review_id])).toEqual([
      ['hide', null],
      ['restore', null],
      ['hide', null],
    ]);
    const again = await ctx.app.inject({
      method: 'POST',
      url: `/v1/venues/${venueId}/reviews`,
      headers: bearer(author),
      payload: { rating: 5, body: 'New', visitedOn: '2026-12-03' },
    });
    expectContract(again, 'POST', '/v1/venues/{venueId}/reviews', 422);
    expect(again.json().error.code).toBe('review_hidden');
  });

  it('rejects a report', async () => {
    const other = await signIn(ctx, 'other@mestni.test', 'Other');
    const created = await ctx.app.inject({
      method: 'POST',
      url: `/v1/venues/${venueId}/reviews`,
      headers: bearer(other),
      payload: { rating: 3, body: 'Fine', visitedOn: '2026-12-02' },
    });
    const report = await ctx.app.inject({
      method: 'POST',
      url: `/v1/reviews/${created.json().id}/reports`,
      headers: bearer(reporter),
      payload: { reason: 'fake' },
    });
    const url = `/v1/admin/reports/${report.json().id}/reject`;
    const res = await ctx.app.inject({ method: 'POST', url, headers: bearer(admin) });
    expectContract(res, 'POST', '/v1/admin/reports/{reportId}/reject', 200);
    expect(res.json().status).toBe('rejected');
    const again = await ctx.app.inject({ method: 'POST', url, headers: bearer(admin) });
    expectContract(again, 'POST', '/v1/admin/reports/{reportId}/reject', 409);
    const missing = await ctx.app.inject({
      method: 'POST',
      url: '/v1/admin/reports/00000000-0000-4000-8000-000000000000/reject',
      headers: bearer(admin),
    });
    expectContract(missing, 'POST', '/v1/admin/reports/{reportId}/reject', 404);
  });
});

describe('hiddenNotice in English', () => {
  it('names the rule, the terms page and the way to object', () => {
    const n = hiddenNotice('conflict_of_interest', {
      locale: 'en',
      displayName: null,
      venueName: 'Krachma Bor',
      visitedOn: '2026-12-01',
      explanation: 'You are listed as the owner.',
      reported: false,
      contactEmail: 'help@example.com',
      legalBaseUrl: 'https://example.com/legal',
    });
    expect(n.subject).toBe('Your review of Krachma Bor has been hidden');
    expect(n.text.startsWith('Hello,')).toBe(true);
    expect(n.text).toContain('section 3, rule 3): https://example.com/legal/en/terms/');
    expect(n.text).toContain('visit on 1 December 2026');
    expect(n.text).not.toContain('report from another user');
    expect(n.text).toContain('help@example.com within 6 months');
    expect(n.text).toContain('Article 21 of the EU Digital Services Act');
  });
});
