import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Config } from '../config.js';
import { withTransaction, type Db, type Queryable } from '../db.js';
import type { Mailer } from '../lib/email.js';
import { ApiError, parse } from '../lib/errors.js';
import { PROFILE_COLUMNS, serializeMe, type ProfileRow } from '../lib/serialize.js';
import { hashSessionToken, hashSignInCode, newSessionToken, newSignInCode, safeEqual } from '../lib/tokens.js';
import { requireAuth } from '../plugins/auth.js';

export const CODE_TTL_SEC = 10 * 60;
export const RESEND_AFTER_SEC = 60;
const MAX_CODES_PER_HOUR = 5;
const MAX_ATTEMPTS = 5;
const MAX_ATTEMPTS_PER_HOUR = 15;

const email = z
  .email()
  .max(254)
  .transform((e) => e.trim().toLowerCase());

const startBody = z.strictObject({ email, locale: z.enum(['bg', 'en']).default('bg') });
const verifyBody = z.strictObject({ email, code: z.string().regex(/^\d{6}$/) });

export function authRoutes(app: FastifyInstance, deps: { db: Db; cfg: Config; mailer: Mailer }) {
  const { db, cfg, mailer } = deps;

  app.post(
    '/v1/auth/email/start',
    { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } },
    async (req, reply) => {
      const body = parse(startBody, req.body);
      const ok = { expiresInSec: CODE_TTL_SEC, resendAfterSec: RESEND_AFTER_SEC };
      if (cfg.testAccounts.has(body.email)) return reply.code(202).send(ok);

      const { rows } = await db.query<{ last_at: Date | null; last_hour: number }>(
        `select max(created_at) as last_at,
                count(*) filter (where created_at > now() - interval '1 hour')::int as last_hour
           from auth_email_codes where email = $1`,
        [body.email],
      );
      const recent = rows[0]!;
      if (recent.last_at) {
        const waitSec = Math.ceil(RESEND_AFTER_SEC - (Date.now() - recent.last_at.getTime()) / 1000);
        if (waitSec > 0) {
          reply.header('retry-after', String(waitSec));
          throw new ApiError(429, 'rate_limited', `Wait ${waitSec}s before requesting a new code`);
        }
      }
      if (recent.last_hour >= MAX_CODES_PER_HOUR) {
        reply.header('retry-after', '3600');
        throw new ApiError(429, 'rate_limited', 'Too many codes requested; try again later');
      }

      const code = newSignInCode();
      const hash = hashSignInCode(cfg.AUTH_CODE_SECRET, body.email, code);
      await withTransaction(db, async (tx) => {
        // A new code replaces any earlier one.
        await tx.query(
          `update auth_email_codes set consumed_at = now() where email = $1 and consumed_at is null`,
          [body.email],
        );
        await tx.query(
          `insert into auth_email_codes (email, code_hash, expires_at, ip)
           values ($1, $2, now() + make_interval(secs => $3), $4)`,
          [body.email, hash, CODE_TTL_SEC, req.ip],
        );
      });
      try {
        await mailer.sendSignInCode(body.email, code, body.locale);
      } catch (err) {
        // Nobody got this code: void it, and don't make them wait before trying again.
        // The row stays, so its attempts and the codes per hour still count.
        await db.query(
          `update auth_email_codes
              set consumed_at = coalesce(consumed_at, now()), created_at = created_at - make_interval(secs => $3)
            where email = $1 and code_hash = $2`,
          [body.email, hash, RESEND_AFTER_SEC],
        );
        throw err;
      }
      return reply.code(202).send(ok);
    },
  );

  app.post(
    '/v1/auth/email/verify',
    { config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } },
    async (req) => {
      const body = parse(verifyBody, req.body);
      const invalid = () => new ApiError(400, 'invalid_code', 'The code is wrong or has expired');

      const testCode = cfg.testAccounts.get(body.email);
      if (testCode !== undefined) {
        if (!safeEqual(testCode, body.code)) throw invalid();
      } else {
        // Budget across all of this email's codes, so new codes don't reset it.
        const budget = await db.query<{ used: number }>(
          `select coalesce(sum(attempts), 0)::int as used from auth_email_codes
            where email = $1 and created_at > now() - interval '1 hour'`,
          [body.email],
        );
        if (budget.rows[0]!.used >= MAX_ATTEMPTS_PER_HOUR) {
          throw new ApiError(429, 'rate_limited', 'Too many attempts; try again later');
        }
        // Claim the attempt before comparing, in one statement. Parallel
        // requests serialise on the row lock and the `attempts < max` check is
        // re-evaluated for each, so at most MAX_ATTEMPTS guesses are ever compared.
        const { rows } = await db.query<{ id: number; code_hash: string; attempts: number }>(
          `update auth_email_codes set attempts = attempts + 1
            where id = (select id from auth_email_codes
                         where email = $1 and consumed_at is null and expires_at > now()
                         order by created_at desc limit 1)
              and consumed_at is null and attempts < $2
            returning id, code_hash, attempts`,
          [body.email, MAX_ATTEMPTS],
        );
        const row = rows[0];
        if (!row) {
          const burned = await db.query(
            `select 1 from auth_email_codes
              where email = $1 and consumed_at is null and expires_at > now() and attempts >= $2`,
            [body.email, MAX_ATTEMPTS],
          );
          if (burned.rowCount) {
            throw new ApiError(400, 'code_attempts_exceeded', 'Too many wrong attempts; request a new code');
          }
          throw invalid();
        }
        if (!safeEqual(row.code_hash, hashSignInCode(cfg.AUTH_CODE_SECRET, body.email, body.code))) {
          if (row.attempts >= MAX_ATTEMPTS) {
            await db.query(`update auth_email_codes set consumed_at = now() where id = $1 and consumed_at is null`, [
              row.id,
            ]);
            throw new ApiError(400, 'code_attempts_exceeded', 'Too many wrong attempts; request a new code');
          }
          throw invalid();
        }
        // Single use: only the request that flips consumed_at wins.
        const consumed = await db.query(
          `update auth_email_codes set consumed_at = now() where id = $1 and consumed_at is null`,
          [row.id],
        );
        if (consumed.rowCount !== 1) throw invalid();
      }

      return withTransaction(db, async (tx) => {
        const inserted = await tx.query<ProfileRow>(
          `insert into profiles (email) values ($1) on conflict (email) do nothing returning ${PROFILE_COLUMNS}`,
          [body.email],
        );
        const isNewUser = inserted.rowCount === 1;
        const profile =
          inserted.rows[0] ??
          (await tx.query<ProfileRow>(`select ${PROFILE_COLUMNS} from profiles where email = $1`, [body.email]))
            .rows[0]!;

        return createSession(tx, cfg, req, profile, isNewUser);
      });
    },
  );

  app.post('/v1/auth/logout', async (req, reply) => {
    const auth = requireAuth(req);
    await db.query(`delete from sessions where id = $1`, [auth.sessionId]);
    return reply.code(204).send();
  });
}

/** Starts a session for the profile; the response of every sign-in route. */
export async function createSession(
  tx: Queryable,
  cfg: Config,
  req: FastifyRequest,
  profile: ProfileRow,
  isNewUser: boolean,
) {
  const token = newSessionToken();
  const { rows } = await tx.query<{ expires_at: Date }>(
    `insert into sessions (profile_id, token_hash, user_agent, expires_at)
     values ($1, $2, $3, now() + make_interval(days => $4))
     returning expires_at`,
    [profile.id, hashSessionToken(token), req.headers['user-agent']?.slice(0, 300) ?? null, cfg.SESSION_TTL_DAYS],
  );
  return {
    token,
    expiresAt: rows[0]!.expires_at.toISOString(),
    isNewUser,
    user: serializeMe(profile),
  };
}

/** Deletes sign-in codes older than a day (they hold IP addresses) and expired sessions. */
export async function pruneAuthData(db: Db): Promise<void> {
  await db.query(`delete from auth_email_codes where created_at < now() - interval '1 day'`);
  await db.query(`delete from sessions where expires_at < now()`);
}
