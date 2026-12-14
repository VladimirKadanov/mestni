import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { withTransaction, type Db, type Queryable } from '../db.js';
import type { RouteDeps } from '../deps.js';
import type { Mailer, Notice } from '../lib/email.js';
import { ApiError, forbidden, notFound, parse } from '../lib/errors.js';
import { HIDE_REASONS, hiddenNotice, restoredNotice } from '../lib/moderation.js';
import { requireAuth } from '../plugins/auth.js';

// Moderation for profiles with role 'admin' (set by hand in the database; see
// docs/operations.md). Hiding a review emails its author the statement of
// reasons the EU Digital Services Act asks for (Art. 17).

const reviewParams = z.object({ reviewId: z.uuid() });
const reportParams = z.object({ reportId: z.uuid() });
const explanation = z.string().trim().min(1).max(1000);
const hideBody = z.strictObject({ reason: z.enum(HIDE_REASONS), explanation });
const restoreBody = z.strictObject({ explanation });

async function requireAdmin(db: Db, req: FastifyRequest): Promise<string> {
  const auth = requireAuth(req);
  const { rows } = await db.query<{ role: string }>(`select role from profiles where id = $1`, [auth.profileId]);
  if (rows[0]?.role !== 'admin') throw forbidden();
  return auth.profileId;
}

interface ReviewForNotice {
  status: 'published' | 'hidden';
  profile_id: string;
  restaurant_id: string;
  visited_on: string;
  email: string;
  display_name: string | null;
  locale: 'bg' | 'en';
  venue_name: string;
  venue_name_latin: string | null;
}

/** Locks the review and loads what the author's email needs. */
async function lockReview(tx: Queryable, reviewId: string) {
  const { rows } = await tx.query<ReviewForNotice>(
    `select rv.status, rv.profile_id, rv.restaurant_id, rv.visited_on, p.email, p.display_name, p.locale,
            r.name as venue_name, r.name_latin as venue_name_latin
       from reviews rv
       join profiles p on p.id = rv.profile_id
       join restaurants r on r.id = rv.restaurant_id
      where rv.id = $1
      for update of rv`,
    [reviewId],
  );
  if (!rows[0]) throw notFound('Review');
  return rows[0];
}

/** Sends after the commit; a failed send is logged and leaves notified_at null. */
async function notify(db: Db, mailer: Mailer, req: FastifyRequest, actionId: string, to: string, notice: Notice) {
  try {
    await mailer.sendNotice(to, notice);
  } catch (err) {
    req.log.error({ err, actionId }, 'moderation email not sent');
    return false;
  }
  try {
    await db.query(`update moderation_actions set notified_at = now() where id = $1`, [actionId]);
  } catch (err) {
    req.log.error({ err, actionId }, 'moderation email sent, but notified_at not recorded');
  }
  return true;
}

function serializeAction(row: {
  id: string;
  review_id: string;
  action: string;
  reason: string | null;
  explanation: string;
  created_at: Date;
}, emailSent: boolean) {
  return {
    id: row.id,
    reviewId: row.review_id,
    action: row.action,
    reason: row.reason,
    explanation: row.explanation,
    emailSent,
    createdAt: row.created_at.toISOString(),
  };
}

export function adminRoutes(app: FastifyInstance, deps: RouteDeps & { mailer: Mailer }) {
  const { db, cfg, mailer } = deps;

  app.get('/v1/admin/reports', async (req) => {
    await requireAdmin(db, req);
    const { rows } = await db.query<{
      id: string;
      reason: string;
      note: string | null;
      created_at: Date;
      review_id: string;
      rating: number;
      body: string;
      review_status: string;
      author_display_name: string | null;
      venue_id: string;
      venue_name: string;
    }>(
      `select rp.id, rp.reason, rp.note, rp.created_at,
              rv.id as review_id, rv.rating, rv.body, rv.status as review_status,
              p.display_name as author_display_name,
              r.id as venue_id, r.name as venue_name
         from reports rp
         join reviews rv on rv.id = rp.review_id
         join profiles p on p.id = rv.profile_id
         join restaurants r on r.id = rv.restaurant_id
        where rp.status = 'open'
        order by rp.created_at, rp.id
        limit 100`,
    );
    return {
      items: rows.map((r) => ({
        id: r.id,
        reason: r.reason,
        note: r.note,
        createdAt: r.created_at.toISOString(),
        review: {
          id: r.review_id,
          rating: r.rating,
          body: r.body,
          status: r.review_status,
          authorDisplayName: r.author_display_name,
          venueId: r.venue_id,
          venueName: r.venue_name,
        },
      })),
    };
  });

  app.post('/v1/admin/reviews/:reviewId/hide', async (req) => {
    const moderatorId = await requireAdmin(db, req);
    const { reviewId } = parse(reviewParams, req.params);
    const body = parse(hideBody, req.body);
    const { review, action, reported } = await withTransaction(db, async (tx) => {
      const review = await lockReview(tx, reviewId);
      if (review.status === 'hidden') throw new ApiError(409, 'already_hidden', 'The review is already hidden');
      await tx.query(`update reviews set status = 'hidden' where id = $1`, [reviewId]);
      const reports = await tx.query(
        `update reports set status = 'action_taken', resolved_at = now()
          where review_id = $1 and status = 'open'`,
        [reviewId],
      );
      const { rows } = await tx.query(
        `insert into moderation_actions (review_id, profile_id, restaurant_id, action, reason, explanation, moderator_id)
         values ($1, $2, $3, 'hide', $4, $5, $6)
         returning id, review_id, action, reason, explanation, created_at`,
        [reviewId, review.profile_id, review.restaurant_id, body.reason, body.explanation, moderatorId],
      );
      return { review, action: rows[0], reported: (reports.rowCount ?? 0) > 0 };
    });
    const notice = hiddenNotice(body.reason, {
      locale: review.locale,
      displayName: review.display_name,
      venueName: review.locale === 'en' ? (review.venue_name_latin ?? review.venue_name) : review.venue_name,
      visitedOn: review.visited_on,
      explanation: body.explanation,
      reported,
      contactEmail: cfg.CONTACT_EMAIL,
      legalBaseUrl: cfg.LEGAL_BASE_URL,
    });
    const sent = await notify(db, mailer, req, action.id, review.email, notice);
    return serializeAction(action, sent);
  });

  app.post('/v1/admin/reviews/:reviewId/restore', async (req) => {
    const moderatorId = await requireAdmin(db, req);
    const { reviewId } = parse(reviewParams, req.params);
    const body = parse(restoreBody, req.body);
    const { review, action } = await withTransaction(db, async (tx) => {
      const review = await lockReview(tx, reviewId);
      if (review.status !== 'hidden') throw new ApiError(409, 'not_hidden', 'The review is not hidden');
      await tx.query(`update reviews set status = 'published' where id = $1`, [reviewId]);
      const { rows } = await tx.query(
        `insert into moderation_actions (review_id, profile_id, restaurant_id, action, explanation, moderator_id)
         values ($1, $2, $3, 'restore', $4, $5)
         returning id, review_id, action, reason, explanation, created_at`,
        [reviewId, review.profile_id, review.restaurant_id, body.explanation, moderatorId],
      );
      return { review, action: rows[0] };
    });
    const notice = restoredNotice({
      locale: review.locale,
      displayName: review.display_name,
      venueName: review.locale === 'en' ? (review.venue_name_latin ?? review.venue_name) : review.venue_name,
      visitedOn: review.visited_on,
      explanation: body.explanation,
      contactEmail: cfg.CONTACT_EMAIL,
      legalBaseUrl: cfg.LEGAL_BASE_URL,
    });
    const sent = await notify(db, mailer, req, action.id, review.email, notice);
    return serializeAction(action, sent);
  });

  app.post('/v1/admin/reports/:reportId/reject', async (req) => {
    await requireAdmin(db, req);
    const { reportId } = parse(reportParams, req.params);
    const { rows } = await db.query<{ id: string; review_id: string; reason: string; status: string; created_at: Date }>(
      `update reports set status = 'rejected', resolved_at = now()
        where id = $1 and status = 'open'
        returning id, review_id, reason, status, created_at`,
      [reportId],
    );
    const r = rows[0];
    if (!r) {
      const exists = await db.query(`select 1 from reports where id = $1`, [reportId]);
      if (!exists.rowCount) throw notFound('Report');
      throw new ApiError(409, 'report_resolved', 'The report is already resolved');
    }
    return { id: r.id, reviewId: r.review_id, reason: r.reason, status: r.status, createdAt: r.created_at.toISOString() };
  });
}
