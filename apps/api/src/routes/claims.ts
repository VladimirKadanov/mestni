import { randomUUID } from 'node:crypto';
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { withTransaction, type Db, type Queryable } from '../db.js';
import type { RouteDeps } from '../deps.js';
import {
  claimApprovedNotice,
  claimRejectedNotice,
  ownerReviewExplanation,
  PROOF_SIZE,
  proofKey,
  setting,
  siblingRejectionNote,
} from '../lib/claims.js';
import type { Mailer, Notice } from '../lib/email.js';
import { ApiError, notFound, parse } from '../lib/errors.js';
import { hideLockedReview, lockReview, sendHiddenNotice, venueNameFor, type HiddenReview } from '../lib/moderation.js';
import { deleteStoredFiles, processImage, readImageUpload, storageUnavailable } from '../lib/photos.js';
import { cancelAbandonedSubscriptions } from '../lib/billing.js';
import { declineUnanswerable } from '../lib/reservations.js';
import { requireAdmin, requireAuth } from '../plugins/auth.js';
import { assertVenueExists } from './reviews.js';

// Claiming a venue: the person sends contact details and proof images, an
// administrator approves (they become an owner) or rejects. Proof images are
// only ever served to administrators.

/** Phone numbers as people write them: digits, spaces, + ( ) - . / */
export const phoneSchema = z
  .string()
  .trim()
  .max(32)
  .regex(/^\+?[0-9][0-9 ()\-./]{2,31}$/, { message: 'Not a phone number' });

const venueParams = z.object({ venueId: z.uuid() });
const claimParams = z.object({ claimId: z.uuid() });
const proofParams = z.object({ claimId: z.uuid(), proofId: z.uuid() });

const createBody = z.strictObject({
  contactEmail: z.email().max(254),
  contactPhone: phoneSchema,
  note: z.string().trim().max(1000).optional(),
});
const approveBody = z.strictObject({ note: z.string().trim().min(1).max(1000).optional() }).optional();
const rejectBody = z.strictObject({ note: z.string().trim().min(1).max(1000) });
const adminListQuery = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'withdrawn']).default('pending'),
});

interface ClaimRow {
  id: string;
  status: string;
  contact_email: string;
  contact_phone: string;
  note: string | null;
  decision_note: string | null;
  decided_at: Date | null;
  created_at: Date;
  venue_id: string;
  venue_name: string;
  venue_name_latin: string | null;
  proof_ids: string[];
}

/** `c` = venue_claims, `r` = restaurants. */
const CLAIM_SELECT = `
  c.id, c.status, c.contact_email, c.contact_phone, c.note, c.decision_note, c.decided_at, c.created_at,
  r.id as venue_id, r.name as venue_name, r.name_latin as venue_name_latin,
  array(select pf.id from venue_claim_proofs pf where pf.claim_id = c.id and pf.deleted_at is null
        order by pf.created_at, pf.id) as proof_ids`;

function serializeClaim(c: ClaimRow) {
  return {
    id: c.id,
    status: c.status,
    venue: { id: c.venue_id, name: c.venue_name, nameLatin: c.venue_name_latin },
    contactEmail: c.contact_email,
    contactPhone: c.contact_phone,
    note: c.note,
    proofCount: c.proof_ids.length,
    decisionNote: c.decision_note,
    decidedAt: c.decided_at?.toISOString() ?? null,
    createdAt: c.created_at.toISOString(),
  };
}

async function loadClaim(db: Db, claimId: string): Promise<ClaimRow | undefined> {
  const { rows } = await db.query<ClaimRow>(
    `select ${CLAIM_SELECT} from venue_claims c join restaurants r on r.id = c.restaurant_id where c.id = $1`,
    [claimId],
  );
  return rows[0];
}

const notPending = () => new ApiError(409, 'claim_not_pending', 'The claim has already been decided or withdrawn');

/** Sends after the commit; a failed send is logged and leaves notified_at null. */
async function notifyClaimant(db: Db, mailer: Mailer, log: FastifyBaseLogger, claimId: string, to: string, notice: Notice) {
  try {
    await mailer.sendNotice(to, notice);
  } catch (err) {
    log.error({ err, claimId }, 'claim decision email not sent');
    return false;
  }
  try {
    await db.query(`update venue_claims set notified_at = now() where id = $1`, [claimId]);
  } catch (err) {
    log.error({ err, claimId }, 'claim decision email sent, but notified_at not recorded');
  }
  return true;
}

interface Claimant {
  claim_id: string;
  email: string;
  display_name: string | null;
  locale: 'bg' | 'en';
  venue_name: string;
  venue_name_latin: string | null;
  decision_note: string;
}

export function claimRoutes(app: FastifyInstance, deps: RouteDeps & { mailer: Mailer }) {
  const { db, cfg, storage, mailer, stripe } = deps;

  // ------------------------------------------------------------ claimant

  app.post(
    '/v1/venues/:venueId/claims',
    { config: { rateLimit: { max: 5, timeWindow: '1 day' } } },
    async (req, reply) => {
      const auth = requireAuth(req);
      const { venueId } = parse(venueParams, req.params);
      const body = parse(createBody, req.body);
      await assertVenueExists(db, venueId);
      const owned = await db.query(`select 1 from venue_owners where restaurant_id = $1`, [venueId]);
      if (owned.rowCount) throw new ApiError(409, 'venue_claimed', 'This venue already has a confirmed owner');
      const { rows } = await db.query<{ id: string }>(
        `insert into venue_claims (restaurant_id, profile_id, contact_email, contact_phone, note)
         values ($1, $2, $3, $4, $5)
         on conflict (restaurant_id, profile_id) where status = 'pending' do nothing
         returning id`,
        [venueId, auth.profileId, body.contactEmail, body.contactPhone, body.note || null],
      );
      if (!rows[0]) throw new ApiError(409, 'claim_pending', 'You already have a pending claim for this venue');
      return reply.code(201).send(serializeClaim((await loadClaim(db, rows[0].id))!));
    },
  );

  app.post(
    '/v1/me/claims/:claimId/proofs',
    { config: { rateLimit: { max: 30, timeWindow: '1 hour' } } },
    async (req, reply) => {
      const auth = requireAuth(req);
      const { claimId } = parse(claimParams, req.params);
      if (!storage) throw storageUnavailable();

      const claim = await db.query<{ profile_id: string; status: string }>(
        `select profile_id, status from venue_claims where id = $1`,
        [claimId],
      );
      // Someone else's claim looks the same as a missing one.
      if (!claim.rows[0] || claim.rows[0].profile_id !== auth.profileId) throw notFound('Claim');
      if (claim.rows[0].status !== 'pending') throw notPending();

      const maxProofs = await setting(db, 'max_proofs_per_claim', 3);
      const countProofs = async (q: Queryable) =>
        (
          await q.query<{ n: number }>(
            `select count(*)::int as n from venue_claim_proofs where claim_id = $1 and deleted_at is null`,
            [claimId],
          )
        ).rows[0]!.n;
      // Checked before reading the upload, and again (locked) before saving it.
      if ((await countProofs(db)) >= maxProofs) throw proofLimit(maxProofs);

      const input = await readImageUpload(req, cfg.PHOTO_MAX_BYTES);
      const { proof } = await processImage(input, { proof: PROOF_SIZE });
      const proofId = randomUUID();
      const key = proofKey(claimId, proofId);
      await storage.put(key, proof.data, 'image/jpeg');

      let saved: { id: string; created_at: Date } | undefined;
      try {
        saved = await withTransaction(db, async (tx) => {
          // Same lock as withdrawal and the admin decision.
          const locked = await tx.query<{ status: string }>(`select status from venue_claims where id = $1 for update`, [
            claimId,
          ]);
          if (!locked.rows[0]) return undefined;
          if (locked.rows[0].status !== 'pending') throw notPending();
          if ((await countProofs(tx)) >= maxProofs) throw proofLimit(maxProofs);
          const { rows } = await tx.query<{ id: string; created_at: Date }>(
            `insert into venue_claim_proofs (id, claim_id, storage_key) values ($1, $2, $3) returning id, created_at`,
            [proofId, claimId, key],
          );
          return rows[0];
        });
      } catch (err) {
        await deleteStoredFiles(storage, [key], req.log);
        throw err;
      }
      if (!saved) {
        // The claim was deleted (account deletion) while the image was processed.
        await deleteStoredFiles(storage, [key], req.log);
        throw notFound('Claim');
      }
      return reply.code(201).send({ id: saved.id, createdAt: saved.created_at.toISOString() });
    },
  );

  app.get('/v1/me/claims', async (req) => {
    const auth = requireAuth(req);
    const { rows } = await db.query<ClaimRow>(
      `select ${CLAIM_SELECT} from venue_claims c join restaurants r on r.id = c.restaurant_id
        where c.profile_id = $1
        order by c.created_at desc, c.id desc`,
      [auth.profileId],
    );
    return { items: rows.map(serializeClaim) };
  });

  app.delete('/v1/me/claims/:claimId', async (req, reply) => {
    const auth = requireAuth(req);
    const { claimId } = parse(claimParams, req.params);
    const keys = await withTransaction(db, async (tx) => {
      const { rows } = await tx.query<{ profile_id: string; status: string }>(
        `select profile_id, status from venue_claims where id = $1 for update`,
        [claimId],
      );
      if (!rows[0] || rows[0].profile_id !== auth.profileId) throw notFound('Claim');
      if (rows[0].status !== 'pending') throw notPending();
      await tx.query(`update venue_claims set status = 'withdrawn', decided_at = now() where id = $1`, [claimId]);
      const marked = await tx.query<{ storage_key: string }>(
        `update venue_claim_proofs set deleted_at = now()
          where claim_id = $1 and deleted_at is null
          returning storage_key`,
        [claimId],
      );
      return marked.rows.map((r) => r.storage_key);
    });
    await deleteStoredFiles(storage, keys, req.log);
    return reply.code(204).send();
  });

  // ------------------------------------------------------------ admin

  app.get('/v1/admin/claims', async (req) => {
    await requireAdmin(db, req);
    const { status } = parse(adminListQuery, req.query);
    const { rows } = await db.query<
      ClaimRow & { claimant_id: string; claimant_email: string; claimant_display_name: string | null; is_claimed: boolean }
    >(
      `select ${CLAIM_SELECT}, r.is_claimed,
              p.id as claimant_id, p.email as claimant_email, p.display_name as claimant_display_name
         from venue_claims c
         join restaurants r on r.id = c.restaurant_id
         join profiles p on p.id = c.profile_id
        where c.status = $1
        order by ${status === 'pending' ? 'c.created_at, c.id' : 'c.decided_at desc, c.id desc'}
        limit 100`,
      [status],
    );
    return {
      items: rows.map((r) => {
        const claim = serializeClaim(r);
        return {
          ...claim,
          venue: { ...claim.venue, isClaimed: r.is_claimed },
          claimant: { id: r.claimant_id, email: r.claimant_email, displayName: r.claimant_display_name },
          proofIds: r.proof_ids,
        };
      }),
    };
  });

  app.get('/v1/admin/claims/:claimId/proofs/:proofId', async (req, reply) => {
    await requireAdmin(db, req);
    const { claimId, proofId } = parse(proofParams, req.params);
    const { rows } = await db.query<{ storage_key: string }>(
      `select storage_key from venue_claim_proofs where id = $1 and claim_id = $2 and deleted_at is null`,
      [proofId, claimId],
    );
    if (!rows[0] || !storage) throw notFound('Proof');
    const obj = await storage.get(rows[0].storage_key);
    if (!obj) throw notFound('Proof');
    reply
      .header('content-type', 'image/jpeg')
      .header('cache-control', 'private, no-store')
      .header('x-content-type-options', 'nosniff');
    if (obj.contentLength !== undefined) reply.header('content-length', obj.contentLength);
    return reply.send(obj.body);
  });

  /** Locks the venue (one decision per venue at a time), then the claim, and loads what the emails need. */
  async function lockClaim(tx: PoolClient, claimId: string) {
    const venue = await tx.query<{ restaurant_id: string }>(`select restaurant_id from venue_claims where id = $1`, [
      claimId,
    ]);
    if (!venue.rows[0]) throw notFound('Claim');
    await tx.query(`select 1 from restaurants where id = $1 for no key update`, [venue.rows[0].restaurant_id]);
    const { rows } = await tx.query<{
      status: string;
      restaurant_id: string;
      profile_id: string;
      email: string;
      display_name: string | null;
      locale: 'bg' | 'en';
      venue_name: string;
      venue_name_latin: string | null;
    }>(
      `select c.status, c.restaurant_id, c.profile_id, p.email, p.display_name, p.locale,
              r.name as venue_name, r.name_latin as venue_name_latin
         from venue_claims c
         join profiles p on p.id = c.profile_id
         join restaurants r on r.id = c.restaurant_id
        where c.id = $1
        for update of c`,
      [claimId],
    );
    if (!rows[0]) throw notFound('Claim');
    if (rows[0].status !== 'pending') throw notPending();
    return rows[0];
  }

  const noticeContext = (c: Omit<Claimant, 'claim_id' | 'decision_note'>, note: string | null) => ({
    locale: c.locale,
    displayName: c.display_name,
    venueName: venueNameFor(c.locale, c.venue_name, c.venue_name_latin),
    note,
    contactEmail: cfg.CONTACT_EMAIL,
    legalBaseUrl: cfg.LEGAL_BASE_URL,
  });

  async function sendRejection(log: FastifyBaseLogger, c: Claimant, retentionDays: number) {
    const notice = claimRejectedNotice({
      ...noticeContext(c, c.decision_note),
      note: c.decision_note,
      proofRetentionDays: retentionDays,
    });
    return notifyClaimant(db, mailer, log, c.claim_id, c.email, notice);
  }

  app.post('/v1/admin/claims/:claimId/approve', async (req) => {
    const adminId = await requireAdmin(db, req);
    const { claimId } = parse(claimParams, req.params);
    const body = parse(approveBody, req.body);
    const note = body?.note ?? null;

    const result = await withTransaction(db, async (tx) => {
      const claim = await lockClaim(tx, claimId);
      const proofs = await tx.query(
        `select 1 from venue_claim_proofs where claim_id = $1 and deleted_at is null limit 1`,
        [claimId],
      );
      if (!proofs.rowCount) throw new ApiError(422, 'proof_required', 'The claim has no proof to check');

      await tx.query(
        `update venue_claims set status = 'approved', decision_note = $2, decided_by = $3, decided_at = now()
          where id = $1`,
        [claimId, note, adminId],
      );
      // is_claimed follows venue_owners (trigger in 0006).
      await tx.query(
        `insert into venue_owners (restaurant_id, profile_id, claim_id) values ($1, $2, $3)
         on conflict (restaurant_id, profile_id) do update set claim_id = excluded.claim_id`,
        [claim.restaurant_id, claim.profile_id, claimId],
      );
      // Other people's open claims for the venue can't succeed any more.
      const siblings = await tx.query<Claimant>(
        `update venue_claims c set status = 'rejected', decided_by = $3, decided_at = now(),
                decision_note = case p.locale when 'en' then $4 else $5 end
           from profiles p, restaurants r
          where p.id = c.profile_id and r.id = c.restaurant_id
            and c.restaurant_id = $1 and c.status = 'pending' and c.id <> $2
          returning c.id as claim_id, p.email, p.display_name, p.locale, r.name as venue_name,
                    r.name_latin as venue_name_latin, c.decision_note`,
        [claim.restaurant_id, claimId, adminId, siblingRejectionNote('en'), siblingRejectionNote('bg')],
      );
      // Owners may not review their own venue: hide an existing review the
      // same way a moderator would, with the statement of reasons.
      const own = await tx.query<{ id: string }>(
        `select id from reviews where restaurant_id = $1 and profile_id = $2 and status = 'published'`,
        [claim.restaurant_id, claim.profile_id],
      );
      let hidden: HiddenReview | null = null;
      if (own.rows[0]) {
        const review = await lockReview(tx, own.rows[0].id);
        hidden = await hideLockedReview(tx, review, {
          reason: 'conflict_of_interest',
          explanation: ownerReviewExplanation(review.locale),
          moderatorId: adminId,
        });
      }
      return { claim, siblings: siblings.rows, hidden };
    });

    const emailSent = await notifyClaimant(
      db,
      mailer,
      req.log,
      claimId,
      result.claim.email,
      claimApprovedNotice(noticeContext(result.claim, note)),
    );
    const retentionDays = await setting(db, 'claim_proof_retention_days', 90);
    for (const sibling of result.siblings) await sendRejection(req.log, sibling, retentionDays);
    if (result.hidden) await sendHiddenNotice(db, mailer, cfg, req.log, result.hidden);

    return {
      ...serializeClaim((await loadClaim(db, claimId))!),
      emailSent,
      hiddenReviewId: result.hidden?.review.id ?? null,
      rejectedClaimIds: result.siblings.map((s) => s.claim_id),
    };
  });

  app.post('/v1/admin/claims/:claimId/reject', async (req) => {
    const adminId = await requireAdmin(db, req);
    const { claimId } = parse(claimParams, req.params);
    const { note } = parse(rejectBody, req.body);
    const claim = await withTransaction(db, async (tx) => {
      const claim = await lockClaim(tx, claimId);
      await tx.query(
        `update venue_claims set status = 'rejected', decision_note = $2, decided_by = $3, decided_at = now()
          where id = $1`,
        [claimId, note, adminId],
      );
      return claim;
    });
    const retentionDays = await setting(db, 'claim_proof_retention_days', 90);
    const emailSent = await sendRejection(req.log, { ...claim, claim_id: claimId, decision_note: note }, retentionDays);
    return {
      ...serializeClaim((await loadClaim(db, claimId))!),
      emailSent,
      hiddenReviewId: null,
      rejectedClaimIds: [],
    };
  });

  app.delete('/v1/admin/venues/:venueId/owners/:profileId', async (req, reply) => {
    await requireAdmin(db, req);
    const { venueId, profileId } = parse(z.object({ venueId: z.uuid(), profileId: z.uuid() }), req.params);
    // is_claimed turns false with the last owner (trigger in 0006).
    const { rowCount } = await db.query(`delete from venue_owners where restaurant_id = $1 and profile_id = $2`, [
      venueId,
      profileId,
    ]);
    if (!rowCount) throw notFound('Owner');
    await declineUnanswerable(db, mailer, req.log, [venueId]);
    await cancelAbandonedSubscriptions(db, stripe, req.log, [venueId], profileId);
    return reply.code(204).send();
  });
}

const proofLimit = (max: number) =>
  new ApiError(422, 'proof_limit_reached', `A claim can have at most ${max} proof images`);
