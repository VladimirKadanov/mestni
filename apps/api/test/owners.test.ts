import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withTransaction } from '../src/db.js';
import { purgeOldClaimProofs } from '../src/lib/claims.js';
import { getOsmCity } from '../src/osm/cities.js';
import { prepareImport, writeImport } from '../src/osm/import.js';
import type { OverpassResult } from '../src/osm/overpass.js';
import {
  bearer,
  expectContract,
  insertVenue,
  multipartFile,
  setup,
  signIn,
  teardown,
  type TestContext,
} from './helpers.js';

let ctx: TestContext;
let admin: string;
let owner: string; // Ани, Bulgarian; claims Кръчма Бор and already reviewed it
let rival: string; // English; a competing claim for the same venue
let stranger: string;
let noName: string; // signed in, no display name
let venueId: string;
let otherVenueId: string;
let ownerReviewId: string;
let strangerReviewId: string;
let ownerClaimId: string;
let rivalClaimId: string;
let ownerProfileId: string;

const png = () => sharp({ create: { width: 40, height: 30, channels: 3, background: '#888888' } }).png().toBuffer();

const uploadProof = async (token: string | null, claimId: string, data?: Buffer) => {
  const { payload, headers } = multipartFile(data ?? (await png()));
  return ctx.app.inject({
    method: 'POST',
    url: `/v1/me/claims/${claimId}/proofs`,
    headers: { ...headers, ...(token ? bearer(token) : {}) },
    payload,
  });
};

const claim = (token: string, venue: string, payload: object = { contactEmail: 'boss@bor.bg', contactPhone: '+359 888 123 456' }) =>
  ctx.app.inject({ method: 'POST', url: `/v1/venues/${venue}/claims`, headers: bearer(token), payload });

const proofKeys = () => [...ctx.storage!.objects.keys()].filter((k) => k.startsWith('claims/'));

beforeAll(async () => {
  ctx = await setup();
  admin = await signIn(ctx, 'admin@mestni.test', 'Admin');
  await ctx.db.query(`update profiles set role = 'admin' where email = 'admin@mestni.test'`);
  owner = await signIn(ctx, 'owner@mestni.test', 'Ани');
  rival = await signIn(ctx, 'rival@mestni.test', 'Rob');
  await ctx.app.inject({ method: 'PATCH', url: '/v1/me', headers: bearer(rival), payload: { locale: 'en' } });
  stranger = await signIn(ctx, 'stranger@mestni.test', 'Стефан');
  noName = await signIn(ctx, 'noname@mestni.test');
  ownerProfileId = (await ctx.db.query(`select id from profiles where email = 'owner@mestni.test'`)).rows[0].id;
  venueId = await insertVenue(ctx.db, { name: 'Кръчма Бор', nameLatin: 'Krachma Bor' });
  otherVenueId = await insertVenue(ctx.db, { name: 'Друго' });
  const review = (token: string, body: string) =>
    ctx.app.inject({
      method: 'POST',
      url: `/v1/venues/${venueId}/reviews`,
      headers: bearer(token),
      payload: { rating: 5, body, visitedOn: '2026-12-01' },
    });
  ownerReviewId = (await review(owner, 'Най-доброто място!')).json().id;
  strangerReviewId = (await review(stranger, 'Бавно обслужване.')).json().id;
});
afterAll(() => teardown(ctx));

describe('claiming a venue', () => {
  it('needs a sign-in and valid contact details', async () => {
    const anon = await ctx.app.inject({
      method: 'POST',
      url: `/v1/venues/${venueId}/claims`,
      payload: { contactEmail: 'a@b.bg', contactPhone: '0888123456' },
    });
    expectContract(anon, 'POST', '/v1/venues/{venueId}/claims', 401);
    for (const payload of [
      { contactEmail: 'not-an-email', contactPhone: '0888123456' },
      { contactEmail: 'a@b.bg', contactPhone: 'call me' },
      { contactEmail: 'a@b.bg' },
      { contactEmail: 'a@b.bg', contactPhone: '0888123456', note: 'x'.repeat(1001) },
    ]) {
      const res = await claim(owner, venueId, payload);
      expectContract(res, 'POST', '/v1/venues/{venueId}/claims', 400);
    }
  });

  it('creates a claim, once per person per venue', async () => {
    const res = await claim(owner, venueId, {
      contactEmail: 'boss@bor.bg',
      contactPhone: '+359 888 123 456',
      note: 'Управител съм от 2019 г.',
    });
    expectContract(res, 'POST', '/v1/venues/{venueId}/claims', 201);
    expect(res.json()).toMatchObject({
      status: 'pending',
      venue: { id: venueId, name: 'Кръчма Бор', nameLatin: 'Krachma Bor' },
      contactEmail: 'boss@bor.bg',
      contactPhone: '+359 888 123 456',
      proofCount: 0,
      decisionNote: null,
      decidedAt: null,
    });
    ownerClaimId = res.json().id;

    const again = await claim(owner, venueId);
    expectContract(again, 'POST', '/v1/venues/{venueId}/claims', 409);
    expect(again.json().error.code).toBe('claim_pending');

    rivalClaimId = (await claim(rival, venueId, { contactEmail: 'rob@example.com', contactPhone: '0888000111' })).json().id;
  });

  it('does not need a display name', async () => {
    const res = await claim(noName, otherVenueId);
    expectContract(res, 'POST', '/v1/venues/{venueId}/claims', 201);
  });

  it('404s for an unknown venue', async () => {
    const res = await claim(owner, '00000000-0000-4000-8000-000000000000');
    expectContract(res, 'POST', '/v1/venues/{venueId}/claims', 404);
  });
});

describe('proof images', () => {
  it('are re-encoded without metadata and stored privately', async () => {
    const jpeg = await sharp({ create: { width: 64, height: 32, channels: 3, background: '#c03020' } })
      .jpeg()
      .withExifMerge({ IFD0: { Make: 'TestCam' } })
      .toBuffer();
    const res = await uploadProof(owner, ownerClaimId, jpeg);
    expectContract(res, 'POST', '/v1/me/claims/{claimId}/proofs', 201);
    const key = `claims/${ownerClaimId}/${res.json().id}.jpg`;
    const stored = ctx.storage!.objects.get(key);
    expect(stored?.contentType).toBe('image/jpeg');
    const meta = await sharp(stored!.body).metadata();
    expect(meta.exif).toBeUndefined();
    expect(stored!.body.includes(Buffer.from('TestCam'))).toBe(false);
    // Not reachable through the public photo URLs.
    const pub = await ctx.app.inject({ method: 'GET', url: `/v1/photos/${res.json().id}/large` });
    expect(pub.statusCode).toBe(404);
  });

  it('allow at most 3 per claim', async () => {
    expectContract(await uploadProof(owner, ownerClaimId), 'POST', '/v1/me/claims/{claimId}/proofs', 201);
    expectContract(await uploadProof(owner, ownerClaimId), 'POST', '/v1/me/claims/{claimId}/proofs', 201);
    const fourth = await uploadProof(owner, ownerClaimId);
    expectContract(fourth, 'POST', '/v1/me/claims/{claimId}/proofs', 422);
    expect(fourth.json().error.code).toBe('proof_limit_reached');
  });

  it('can only be added by the claimant', async () => {
    expectContract(await uploadProof(stranger, ownerClaimId), 'POST', '/v1/me/claims/{claimId}/proofs', 404);
    expectContract(await uploadProof(null, ownerClaimId), 'POST', '/v1/me/claims/{claimId}/proofs', 401);
  });

  it('are listed with the claim', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/v1/me/claims', headers: bearer(owner) });
    expectContract(res, 'GET', '/v1/me/claims', 200);
    expect(res.json().items).toHaveLength(1);
    expect(res.json().items[0]).toMatchObject({ id: ownerClaimId, proofCount: 3, venue: { name: 'Кръчма Бор' } });
    const others = await ctx.app.inject({ method: 'GET', url: '/v1/me/claims', headers: bearer(stranger) });
    expect(others.json().items).toEqual([]);
  });
});

describe('withdrawing a claim', () => {
  it('deletes its proof files and closes it', async () => {
    const created = await claim(stranger, otherVenueId);
    const claimId = created.json().id;
    const proofId = (await uploadProof(stranger, claimId)).json().id;
    const key = `claims/${claimId}/${proofId}.jpg`;
    expect(ctx.storage!.objects.has(key)).toBe(true);

    const notMine = await ctx.app.inject({ method: 'DELETE', url: `/v1/me/claims/${claimId}`, headers: bearer(owner) });
    expectContract(notMine, 'DELETE', '/v1/me/claims/{claimId}', 404);

    const res = await ctx.app.inject({ method: 'DELETE', url: `/v1/me/claims/${claimId}`, headers: bearer(stranger) });
    expectContract(res, 'DELETE', '/v1/me/claims/{claimId}', 204);
    expect(ctx.storage!.objects.has(key)).toBe(false);
    const { rows } = await ctx.db.query(`select status, decided_at from venue_claims where id = $1`, [claimId]);
    expect(rows[0].status).toBe('withdrawn');
    expect(rows[0].decided_at).toBeInstanceOf(Date);

    const again = await ctx.app.inject({ method: 'DELETE', url: `/v1/me/claims/${claimId}`, headers: bearer(stranger) });
    expectContract(again, 'DELETE', '/v1/me/claims/{claimId}', 409);
    const upload = await uploadProof(stranger, claimId);
    expectContract(upload, 'POST', '/v1/me/claims/{claimId}/proofs', 409);
    expect(upload.json().error.code).toBe('claim_not_pending');
  });
});

describe('admin claim review', () => {
  it('is only for admins', async () => {
    const proofId = (await ctx.db.query(`select id from venue_claim_proofs where claim_id = $1 limit 1`, [ownerClaimId]))
      .rows[0].id;
    const proofUrl = `/v1/admin/claims/${ownerClaimId}/proofs/${proofId}`;
    expectContract(await ctx.app.inject({ method: 'GET', url: '/v1/admin/claims' }), 'GET', '/v1/admin/claims', 401);
    for (const token of [owner, stranger]) {
      const list = await ctx.app.inject({ method: 'GET', url: '/v1/admin/claims', headers: bearer(token) });
      expectContract(list, 'GET', '/v1/admin/claims', 403);
      const proof = await ctx.app.inject({ method: 'GET', url: proofUrl, headers: bearer(token) });
      expectContract(proof, 'GET', '/v1/admin/claims/{claimId}/proofs/{proofId}', 403);
    }
    expect((await ctx.app.inject({ method: 'GET', url: proofUrl })).statusCode).toBe(401);
    const approve = await ctx.app.inject({
      method: 'POST',
      url: `/v1/admin/claims/${ownerClaimId}/approve`,
      headers: bearer(owner),
    });
    expectContract(approve, 'POST', '/v1/admin/claims/{claimId}/approve', 403);
    const reject = await ctx.app.inject({
      method: 'POST',
      url: `/v1/admin/claims/${rivalClaimId}/reject`,
      headers: bearer(stranger),
      payload: { note: 'x' },
    });
    expectContract(reject, 'POST', '/v1/admin/claims/{claimId}/reject', 403);
    const remove = await ctx.app.inject({
      method: 'DELETE',
      url: `/v1/admin/venues/${venueId}/owners/${ownerProfileId}`,
      headers: bearer(owner),
    });
    expectContract(remove, 'DELETE', '/v1/admin/venues/{venueId}/owners/{profileId}', 403);
  });

  it('lists pending claims with the claimant and proofs, and serves proofs to admins only uncached', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/v1/admin/claims', headers: bearer(admin) });
    expectContract(res, 'GET', '/v1/admin/claims', 200);
    const item = res.json().items.find((c: { id: string }) => c.id === ownerClaimId);
    expect(item).toMatchObject({
      status: 'pending',
      contactPhone: '+359 888 123 456',
      note: 'Управител съм от 2019 г.',
      claimant: { email: 'owner@mestni.test', displayName: 'Ани' },
      venue: { id: venueId, isClaimed: false },
    });
    expect(item.proofIds).toHaveLength(3);

    const img = await ctx.app.inject({
      method: 'GET',
      url: `/v1/admin/claims/${ownerClaimId}/proofs/${item.proofIds[0]}`,
      headers: bearer(admin),
    });
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/jpeg');
    expect(img.headers['cache-control']).toBe('private, no-store');
    // The proof id must belong to the claim in the URL.
    const wrong = await ctx.app.inject({
      method: 'GET',
      url: `/v1/admin/claims/${rivalClaimId}/proofs/${item.proofIds[0]}`,
      headers: bearer(admin),
    });
    expectContract(wrong, 'GET', '/v1/admin/claims/{claimId}/proofs/{proofId}', 404);

    const bad = await ctx.app.inject({ method: 'GET', url: '/v1/admin/claims?status=nope', headers: bearer(admin) });
    expectContract(bad, 'GET', '/v1/admin/claims', 400);
  });

  it('will not approve a claim without proof', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/v1/admin/claims/${rivalClaimId}/approve`,
      headers: bearer(admin),
    });
    expectContract(res, 'POST', '/v1/admin/claims/{claimId}/approve', 422);
    expect(res.json().error.code).toBe('proof_required');
    expect(ctx.sentNotices).toHaveLength(0);
  });

  it('requires a note to reject', async () => {
    for (const payload of [{}, { note: '   ' }]) {
      const res = await ctx.app.inject({
        method: 'POST',
        url: `/v1/admin/claims/${rivalClaimId}/reject`,
        headers: bearer(admin),
        payload,
      });
      expectContract(res, 'POST', '/v1/admin/claims/{claimId}/reject', 400);
    }
  });

  it('approves: owner row, badge, rival claim rejected, emails, own review hidden', async () => {
    await uploadProof(rival, rivalClaimId);
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/v1/admin/claims/${ownerClaimId}/approve`,
      headers: bearer(admin),
      payload: { note: 'Фактурата е наред.' },
    });
    expectContract(res, 'POST', '/v1/admin/claims/{claimId}/approve', 200);
    expect(res.json()).toMatchObject({
      id: ownerClaimId,
      status: 'approved',
      decisionNote: 'Фактурата е наред.',
      emailSent: true,
      hiddenReviewId: ownerReviewId,
      rejectedClaimIds: [rivalClaimId],
    });

    const owners = await ctx.db.query(`select profile_id, claim_id from venue_owners where restaurant_id = $1`, [venueId]);
    expect(owners.rows).toEqual([{ profile_id: ownerProfileId, claim_id: ownerClaimId }]);

    const page = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}` });
    expectContract(page, 'GET', '/v1/venues/{venueId}', 200);
    expect(page.json()).toMatchObject({ isClaimed: true, viewer: { isOwner: false } });
    const list = await ctx.app.inject({ method: 'GET', url: '/v1/venues?q=bor' });
    expectContract(list, 'GET', '/v1/venues', 200);
    expect(list.json().items.find((v: { id: string }) => v.id === venueId).isClaimed).toBe(true);
    const mine = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}`, headers: bearer(owner) });
    expect(mine.json().viewer).toEqual({ isOwner: true });

    const me = await ctx.app.inject({ method: 'GET', url: '/v1/me', headers: bearer(owner) });
    expectContract(me, 'GET', '/v1/me', 200);
    expect(me.json()).toMatchObject({ role: 'user', ownedVenues: [{ id: venueId, name: 'Кръчма Бор', nameLatin: 'Krachma Bor' }] });
    const adminMe = await ctx.app.inject({ method: 'GET', url: '/v1/me', headers: bearer(admin) });
    expect(adminMe.json()).toMatchObject({ role: 'admin', ownedVenues: [] });

    const rivalClaims = await ctx.app.inject({ method: 'GET', url: '/v1/me/claims', headers: bearer(rival) });
    expect(rivalClaims.json().items[0]).toMatchObject({
      status: 'rejected',
      decisionNote: 'Another claim for this venue was approved.',
    });

    // Approval (Bulgarian), the rival's rejection (English), the hide notice (Bulgarian).
    const byTo = (to: string) => ctx.sentNotices.filter((n) => n.to === to);
    const [approval, hideNotice] = byTo('owner@mestni.test');
    expect(approval!.subject).toBe('Потвърдихме ви като собственик на Кръчма Бор в Местни');
    expect(approval!.text).toContain('Здравейте, Ани,');
    expect(approval!.text).toContain('Бележка от нашия екип: Фактурата е наред.');
    expect(approval!.text).toContain('раздел 3, правило 3');
    expect(hideNotice!.subject).toBe('Ревюто ви за Кръчма Бор е скрито');
    expect(hideNotice!.text).toContain('свързани сте със заведението (конфликт на интереси)');
    expect(hideNotice!.text).toContain('Собствениците не могат да пишат ревюта');
    const [rejection] = byTo('rival@mestni.test');
    expect(rejection!.subject).toBe('Your claim for Krachma Bor was not approved');
    expect(rejection!.text).toContain('Reason: Another claim for this venue was approved.');
    expect(rejection!.text).toContain('90 days after this decision');

    const review = await ctx.db.query(`select status from reviews where id = $1`, [ownerReviewId]);
    expect(review.rows[0].status).toBe('hidden');
    const action = await ctx.db.query(
      `select reason, notified_at from moderation_actions where review_id = $1`,
      [ownerReviewId],
    );
    expect(action.rows[0].reason).toBe('conflict_of_interest');
    expect(action.rows[0].notified_at).toBeInstanceOf(Date);
    const claimRow = await ctx.db.query(`select notified_at, decided_by from venue_claims where id = $1`, [ownerClaimId]);
    expect(claimRow.rows[0].notified_at).toBeInstanceOf(Date);
    expect(claimRow.rows[0].decided_by).not.toBeNull();
  });

  it('refuses to decide a claim twice and new claims on a claimed venue', async () => {
    const again = await ctx.app.inject({
      method: 'POST',
      url: `/v1/admin/claims/${ownerClaimId}/reject`,
      headers: bearer(admin),
      payload: { note: 'x' },
    });
    expectContract(again, 'POST', '/v1/admin/claims/{claimId}/reject', 409);
    expect(again.json().error.code).toBe('claim_not_pending');
    const res = await claim(stranger, venueId);
    expectContract(res, 'POST', '/v1/venues/{venueId}/claims', 409);
    expect(res.json().error.code).toBe('venue_claimed');
  });

  it('rejects with the note, in the claimant\'s language', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/v1/admin/claims/${(await ctx.db.query(`select id from venue_claims where profile_id = (select id from profiles where email = 'noname@mestni.test')`)).rows[0].id}/reject`,
      headers: bearer(admin),
      payload: { note: 'Снимката не показва името на заведението.' },
    });
    expectContract(res, 'POST', '/v1/admin/claims/{claimId}/reject', 200);
    expect(res.json()).toMatchObject({ status: 'rejected', emailSent: true, decisionNote: 'Снимката не показва името на заведението.' });
    const mail = ctx.sentNotices.at(-1)!;
    expect(mail.to).toBe('noname@mestni.test');
    expect(mail.subject).toBe('Заявката ви за Друго не е одобрена');
    expect(mail.text.startsWith('Здравейте,\n\n')).toBe(true);
    expect(mail.text).toContain('Причина: Снимката не показва името на заведението.');

    const decided = await ctx.app.inject({ method: 'GET', url: '/v1/admin/claims?status=rejected', headers: bearer(admin) });
    expectContract(decided, 'GET', '/v1/admin/claims', 200);
    expect(decided.json().items).toHaveLength(2);
  });
});

describe('what an owner can do', () => {
  it('cannot review their own venue', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/v1/venues/${venueId}/reviews`,
      headers: bearer(owner),
      payload: { rating: 5, visitedOn: '2026-12-02' },
    });
    expectContract(res, 'POST', '/v1/venues/{venueId}/reviews', 422);
    expect(res.json().error.code).toBe('owner_cannot_review');
  });

  it('edits the venue details, which turns OSM sync off and is logged', async () => {
    const payload = {
      phone: '+359 2 987 6543',
      website: 'http://bor.bg/',
      openingHours: 'Mo-Su 10:00-22:00',
      priceLevel: 2,
      menuUrl: 'https://bor.bg/menu.pdf',
    };
    const res = await ctx.app.inject({ method: 'PATCH', url: `/v1/venues/${venueId}`, headers: bearer(owner), payload });
    expectContract(res, 'PATCH', '/v1/venues/{venueId}', 200);
    expect(res.json()).toMatchObject({ ...payload, viewer: { isOwner: true } });

    const { rows } = await ctx.db.query(`select osm_sync from restaurants where id = $1`, [venueId]);
    expect(rows[0].osm_sync).toBe(false);
    const edits = await ctx.db.query(`select profile_id, changed from venue_edits where restaurant_id = $1`, [venueId]);
    expect(edits.rows).toHaveLength(1);
    expect(edits.rows[0].profile_id).toBe(ownerProfileId);
    expect(edits.rows[0].changed).toEqual({
      phone: { old: null, new: '+359 2 987 6543' },
      website: { old: null, new: 'http://bor.bg/' },
      openingHours: { old: null, new: 'Mo-Su 10:00-22:00' },
      priceLevel: { old: null, new: 2 },
      menuUrl: { old: null, new: 'https://bor.bg/menu.pdf' },
    });

    // Clearing a field; an unchanged value is not logged.
    const clear = await ctx.app.inject({
      method: 'PATCH',
      url: `/v1/venues/${venueId}`,
      headers: bearer(owner),
      payload: { website: null, priceLevel: 2 },
    });
    expectContract(clear, 'PATCH', '/v1/venues/{venueId}', 200);
    expect(clear.json().website).toBeNull();
    const last = await ctx.db.query(`select changed from venue_edits where restaurant_id = $1 order by id desc limit 1`, [venueId]);
    expect(last.rows[0].changed).toEqual({ website: { old: 'http://bor.bg/', new: null } });
  });

  it('refuses edits from non-owners and bad values', async () => {
    const other = await ctx.app.inject({
      method: 'PATCH',
      url: `/v1/venues/${venueId}`,
      headers: bearer(stranger),
      payload: { phone: '0888 000 000' },
    });
    expectContract(other, 'PATCH', '/v1/venues/{venueId}', 403);
    const anon = await ctx.app.inject({ method: 'PATCH', url: `/v1/venues/${venueId}`, payload: { phone: '0888 000 000' } });
    expectContract(anon, 'PATCH', '/v1/venues/{venueId}', 401);
    const notOwned = await ctx.app.inject({
      method: 'PATCH',
      url: `/v1/venues/${otherVenueId}`,
      headers: bearer(owner),
      payload: { phone: '0888 000 000' },
    });
    expectContract(notOwned, 'PATCH', '/v1/venues/{venueId}', 403);
    for (const payload of [
      {},
      { phone: 'call me maybe' },
      { phone: '1'.repeat(33) },
      { website: 'ftp://bor.bg' },
      { website: 'javascript:alert(1)' },
      { menuUrl: 'http://bor.bg/menu' },
      { priceLevel: 5 },
      { openingHours: '' },
      { name: 'New name' },
    ]) {
      const res = await ctx.app.inject({ method: 'PATCH', url: `/v1/venues/${venueId}`, headers: bearer(owner), payload });
      expectContract(res, 'PATCH', '/v1/venues/{venueId}', 400);
    }
  });

  it('lets admins edit any venue', async () => {
    const res = await ctx.app.inject({
      method: 'PATCH',
      url: `/v1/venues/${otherVenueId}`,
      headers: bearer(admin),
      payload: { priceLevel: 3 },
    });
    expectContract(res, 'PATCH', '/v1/venues/{venueId}', 200);
    expect(res.json()).toMatchObject({ priceLevel: 3, viewer: { isOwner: false } });
  });

  it('replies to a review; the reply shows without the owner\'s identity', async () => {
    const res = await ctx.app.inject({
      method: 'PUT',
      url: `/v1/reviews/${strangerReviewId}/reply`,
      headers: bearer(owner),
      payload: { body: '  Благодарим, ще се подобрим!  ' },
    });
    expectContract(res, 'PUT', '/v1/reviews/{reviewId}/reply', 200);
    expect(res.json().body).toBe('Благодарим, ще се подобрим!');

    const list = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}/reviews` });
    expectContract(list, 'GET', '/v1/venues/{venueId}/reviews', 200);
    const item = list.json().items.find((r: { id: string }) => r.id === strangerReviewId);
    expect(item.ownerReply).toEqual({ body: 'Благодарим, ще се подобрим!', createdAt: expect.any(String), updatedAt: expect.any(String) });
    expect(list.body).not.toContain(ownerProfileId);
    expect(list.body).not.toContain('Ани');

    const mine = await ctx.app.inject({ method: 'GET', url: '/v1/me/reviews', headers: bearer(stranger) });
    expectContract(mine, 'GET', '/v1/me/reviews', 200);
    expect(mine.json().items[0].ownerReply.body).toBe('Благодарим, ще се подобрим!');

    const update = await ctx.app.inject({
      method: 'PUT',
      url: `/v1/reviews/${strangerReviewId}/reply`,
      headers: bearer(owner),
      payload: { body: 'Благодарим! Вече имаме още един сервитьор.' },
    });
    expectContract(update, 'PUT', '/v1/reviews/{reviewId}/reply', 200);
    expect(update.json().createdAt).toBe(res.json().createdAt);
    expect(update.json().updatedAt >= res.json().updatedAt).toBe(true);
    const count = await ctx.db.query(`select count(*)::int as n from review_replies`);
    expect(count.rows[0].n).toBe(1);
  });

  it('refuses replies from non-owners, to hidden reviews and empty ones', async () => {
    const other = await ctx.app.inject({
      method: 'PUT',
      url: `/v1/reviews/${strangerReviewId}/reply`,
      headers: bearer(stranger),
      payload: { body: 'Аз съм собственикът' },
    });
    expectContract(other, 'PUT', '/v1/reviews/{reviewId}/reply', 403);
    const hidden = await ctx.app.inject({
      method: 'PUT',
      url: `/v1/reviews/${ownerReviewId}/reply`,
      headers: bearer(owner),
      payload: { body: 'x' },
    });
    expectContract(hidden, 'PUT', '/v1/reviews/{reviewId}/reply', 404);
    for (const payload of [{ body: '   ' }, { body: 'x'.repeat(2001) }, {}]) {
      const res = await ctx.app.inject({
        method: 'PUT',
        url: `/v1/reviews/${strangerReviewId}/reply`,
        headers: bearer(owner),
        payload,
      });
      expectContract(res, 'PUT', '/v1/reviews/{reviewId}/reply', 400);
    }
  });

  it('deletes a reply (owner or admin)', async () => {
    const url = `/v1/reviews/${strangerReviewId}/reply`;
    const other = await ctx.app.inject({ method: 'DELETE', url, headers: bearer(stranger) });
    expectContract(other, 'DELETE', '/v1/reviews/{reviewId}/reply', 403);
    const byAdmin = await ctx.app.inject({ method: 'DELETE', url, headers: bearer(admin) });
    expectContract(byAdmin, 'DELETE', '/v1/reviews/{reviewId}/reply', 204);
    const gone = await ctx.app.inject({ method: 'DELETE', url, headers: bearer(owner) });
    expectContract(gone, 'DELETE', '/v1/reviews/{reviewId}/reply', 404);

    await ctx.app.inject({ method: 'PUT', url, headers: bearer(owner), payload: { body: 'Отново' } });
    const byOwner = await ctx.app.inject({ method: 'DELETE', url, headers: bearer(owner) });
    expectContract(byOwner, 'DELETE', '/v1/reviews/{reviewId}/reply', 204);
    const list = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}/reviews` });
    expect(list.json().items.find((r: { id: string }) => r.id === strangerReviewId).ownerReply).toBeNull();
  });
});

describe('OSM re-import after an owner edit', () => {
  it('keeps the owner\'s details', async () => {
    const sofia = getOsmCity('sofia');
    const snapshot = (phone: string): OverpassResult => ({
      osm3s: { timestamp_osm_base: '2026-12-10T12:00:00Z' },
      elements: [
        {
          type: 'node',
          id: 9001,
          lat: 42.6935,
          lon: 23.3245,
          tags: { amenity: 'restaurant', name: 'Скара Бар', phone, website: 'https://skara.example/' },
        },
      ],
    } as OverpassResult);
    const run = (phone: string) =>
      withTransaction(ctx.db, (tx) =>
        writeImport(tx, prepareImport(snapshot(phone), sofia), sofia, { source: 'test', closeMissing: false }),
      );
    await run('+359 2 111 1111');
    const id = (await ctx.db.query(`select id from restaurants where osm_id = 9001`)).rows[0].id;
    await ctx.db.query(`insert into venue_owners (restaurant_id, profile_id) values ($1, $2)`, [id, ownerProfileId]);
    const edit = await ctx.app.inject({
      method: 'PATCH',
      url: `/v1/venues/${id}`,
      headers: bearer(owner),
      payload: { phone: '+359 2 222 2222' },
    });
    expect(edit.statusCode).toBe(200);

    const stats = await run('+359 2 333 3333');
    expect(stats.keptManualEdits).toBe(1);
    const { rows } = await ctx.db.query(`select phone, website from restaurants where id = $1`, [id]);
    expect(rows[0]).toEqual({ phone: '+359 2 222 2222', website: 'https://skara.example/' });
    await ctx.db.query(`delete from venue_owners where restaurant_id = $1`, [id]);
  });
});

describe('retention', () => {
  it('purges proof files after the retention period, keeping claims behind a current owner', async () => {
    // A recent rejection is untouched; an old one goes completely; the
    // approved claim of a current owner loses its files but stays.
    const recent = (await claim(stranger, otherVenueId)).json().id;
    await uploadProof(stranger, recent);
    await ctx.app.inject({
      method: 'POST',
      url: `/v1/admin/claims/${recent}/reject`,
      headers: bearer(admin),
      payload: { note: 'Не е ясно.' },
    });
    await ctx.db.query(
      `update venue_claims set decided_at = now() - interval '91 days' where id = any($1::uuid[])`,
      [[rivalClaimId, ownerClaimId]],
    );
    const before = proofKeys();
    const result = await purgeOldClaimProofs(ctx.db, ctx.storage, { error: () => {} });
    expect(result).toEqual({ proofsDeleted: 4, claimsDeleted: 1 });

    const after = proofKeys();
    expect(after).toHaveLength(before.length - 4);
    expect(after.every((k) => k.startsWith(`claims/${recent}/`))).toBe(true);
    const claims = await ctx.db.query(`select id from venue_claims where id = any($1::uuid[]) order by id`, [
      [rivalClaimId, ownerClaimId, recent],
    ]);
    expect(claims.rows.map((r) => r.id).sort()).toEqual([ownerClaimId, recent].sort());
    const kept = await ctx.db.query(
      `select count(*)::int as n from venue_claim_proofs where claim_id = $1 and deleted_at is not null`,
      [ownerClaimId],
    );
    expect(kept.rows[0].n).toBe(3);
    const mine = await ctx.app.inject({ method: 'GET', url: '/v1/me/claims', headers: bearer(owner) });
    expect(mine.json().items[0]).toMatchObject({ status: 'approved', proofCount: 0 });

    // Running it again changes nothing.
    expect(await purgeOldClaimProofs(ctx.db, ctx.storage, { error: () => {} })).toEqual({ proofsDeleted: 0, claimsDeleted: 0 });
  });
});

describe('removing owners', () => {
  it('admin removal clears the badge when no owner is left', async () => {
    const url = `/v1/admin/venues/${venueId}/owners/${ownerProfileId}`;
    const res = await ctx.app.inject({ method: 'DELETE', url, headers: bearer(admin) });
    expectContract(res, 'DELETE', '/v1/admin/venues/{venueId}/owners/{profileId}', 204);
    const page = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}`, headers: bearer(owner) });
    expect(page.json()).toMatchObject({ isClaimed: false, viewer: { isOwner: false } });
    const again = await ctx.app.inject({ method: 'DELETE', url, headers: bearer(admin) });
    expectContract(again, 'DELETE', '/v1/admin/venues/{venueId}/owners/{profileId}', 404);
  });

  it('account deletion removes claims, proof files and ownership', async () => {
    const leaver = await signIn(ctx, 'leaver@mestni.test');
    const owned = await insertVenue(ctx.db, { name: 'Напускам' });
    const pendingVenue = await insertVenue(ctx.db, { name: 'Чакам' });
    const approvedClaim = (await claim(leaver, owned)).json().id;
    await uploadProof(leaver, approvedClaim);
    await ctx.app.inject({ method: 'POST', url: `/v1/admin/claims/${approvedClaim}/approve`, headers: bearer(admin) });
    const pendingClaim = (await claim(leaver, pendingVenue)).json().id;
    await uploadProof(leaver, pendingClaim);
    expect((await ctx.db.query(`select is_claimed from restaurants where id = $1`, [owned])).rows[0].is_claimed).toBe(true);
    const leaverKeys = proofKeys().filter((k) => k.startsWith(`claims/${approvedClaim}/`) || k.startsWith(`claims/${pendingClaim}/`));
    expect(leaverKeys).toHaveLength(2);

    const del = await ctx.app.inject({ method: 'DELETE', url: '/v1/me', headers: bearer(leaver) });
    expect(del.statusCode).toBe(204);
    expect((await ctx.db.query(`select is_claimed from restaurants where id = $1`, [owned])).rows[0].is_claimed).toBe(false);
    expect(proofKeys().filter((k) => leaverKeys.includes(k))).toEqual([]);
    const left = await ctx.db.query(`select count(*)::int as n from venue_claims where id = any($1::uuid[])`, [
      [approvedClaim, pendingClaim],
    ]);
    expect(left.rows[0].n).toBe(0);
  });

  it('account deletion of an owner also deletes their replies', async () => {
    const replier = await signIn(ctx, 'replier@mestni.test');
    const rid = (await ctx.db.query(`select id from profiles where email = 'replier@mestni.test'`)).rows[0].id;
    await ctx.db.query(`insert into venue_owners (restaurant_id, profile_id) values ($1, $2)`, [venueId, rid]);
    const put = await ctx.app.inject({
      method: 'PUT',
      url: `/v1/reviews/${strangerReviewId}/reply`,
      headers: bearer(replier),
      payload: { body: 'Благодарим!' },
    });
    expect(put.statusCode).toBe(200);
    await ctx.app.inject({ method: 'DELETE', url: '/v1/me', headers: bearer(replier) });
    expect((await ctx.db.query(`select count(*)::int as n from review_replies`)).rows[0].n).toBe(0);
    expect((await ctx.db.query(`select is_claimed from restaurants where id = $1`, [venueId])).rows[0].is_claimed).toBe(false);
  });
});
