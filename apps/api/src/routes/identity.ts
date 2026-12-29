import type { FastifyInstance, FastifyRequest } from 'fastify';
import { errors as joseErrors } from 'jose';
import { z } from 'zod';
import type { Config } from '../config.js';
import { withTransaction, type Db } from '../db.js';
import { ApiError, parse } from '../lib/errors.js';
import {
  EmailMissing,
  encryptRefreshToken,
  exchangeAppleCode,
  InvalidIdentityToken,
  verifyIdentityToken,
  type IdentityDeps,
  type Provider,
} from '../lib/identity.js';
import { PROFILE_COLUMNS, type ProfileRow } from '../lib/serialize.js';
import { createSession } from './auth.js';
import { displayName } from './me.js';

const token = z.string().min(1).max(8192);
const nonce = z.string().min(1).max(256);

const appleBody = z.strictObject({
  identityToken: token,
  nonce: nonce.optional(),
  authorizationCode: z.string().min(1).max(1024).optional(),
  redirectUri: z.url({ protocol: /^https?$/ }).max(2048).optional(),
  // Only used if it passes the display name rules; a longer one is ignored, not an error.
  fullName: z.string().max(200).optional(),
});
const googleBody = z.strictObject({ idToken: token, nonce: nonce.optional() });

const NAMES: Record<Provider, string> = { apple: 'Apple', google: 'Google' };

export function identityRoutes(app: FastifyInstance, deps: { db: Db; cfg: Config; identity: IdentityDeps }) {
  const { db, cfg, identity } = deps;
  const audiences: Record<Provider, string[]> = { apple: cfg.appleAudiences, google: cfg.googleClientIds };

  app.get('/v1/auth/providers', async () => ({
    email: true,
    apple: audiences.apple.length > 0,
    google: audiences.google.length > 0,
  }));

  /** Verifies the token, finds or creates the profile, and starts a session. */
  async function signIn(
    req: FastifyRequest,
    provider: Provider,
    idToken: string,
    opts: { nonce?: string; fullName?: string },
  ) {
    if (audiences[provider].length === 0) {
      throw new ApiError(503, 'sign_in_unavailable', `Sign in with ${NAMES[provider]} is not configured`);
    }
    let verified;
    try {
      verified = await verifyIdentityToken(provider, idToken, {
        audiences: audiences[provider],
        nonce: opts.nonce,
        keys: identity.keys[provider],
      });
    } catch (err) {
      if (err instanceof EmailMissing) {
        throw new ApiError(422, 'email_required', 'The account has no verified email address');
      }
      if (err instanceof InvalidIdentityToken) {
        req.log.info({ provider, reason: err.message }, 'identity token rejected');
        throw new ApiError(401, 'invalid_token', 'The sign-in token is not valid');
      }
      // The provider's keys could not be fetched.
      if (err instanceof joseErrors.JWKSTimeout || !(err instanceof joseErrors.JOSEError)) {
        req.log.warn({ provider, err }, 'identity keys unavailable');
        throw new ApiError(503, 'sign_in_unavailable', `Sign in with ${NAMES[provider]} is unavailable right now`);
      }
      throw err;
    }
    const { subject, email, audience } = verified;

    return withTransaction(db, async (tx) => {
      const known = await tx.query<{ profile_id: string }>(
        `update auth_identities set last_used_at = now(), email = $3
          where provider = $1 and subject = $2
          returning profile_id`,
        [provider, subject, email],
      );
      let profileId = known.rows[0]?.profile_id;
      let isNewUser = false;
      if (!profileId) {
        // Same email as an existing profile: the provider verified it, just as
        // an email code would, so link to that profile. Otherwise create one
        // exactly like email sign-in does.
        const inserted = await tx.query<{ id: string }>(
          `insert into profiles (email) values ($1) on conflict (email) do nothing returning id`,
          [email],
        );
        isNewUser = inserted.rowCount === 1;
        const ownerId =
          inserted.rows[0]?.id ??
          (await tx.query<{ id: string }>(`select id from profiles where email = $1`, [email])).rows[0]!.id;
        // A parallel first sign-in may have linked it already; keep that link.
        const linked = await tx.query<{ profile_id: string }>(
          `insert into auth_identities (provider, subject, profile_id, email) values ($1, $2, $3, $4)
           on conflict (provider, subject) do update set last_used_at = now()
           returning profile_id`,
          [provider, subject, ownerId, email],
        );
        profileId = linked.rows[0]!.profile_id;

        // Apple shares the name only on the first authorisation. It may fill
        // an empty display name; Google's name is never used.
        const name = displayName.safeParse(opts.fullName);
        if (provider === 'apple' && opts.fullName !== undefined && name.success) {
          await tx.query(`update profiles set display_name = $2 where id = $1 and display_name is null`, [
            profileId,
            name.data,
          ]);
        }
      }
      const { rows } = await tx.query<ProfileRow>(`select ${PROFILE_COLUMNS} from profiles where id = $1`, [
        profileId,
      ]);
      return { session: await createSession(tx, cfg, req, rows[0]!, isNewUser), subject, audience };
    });
  }

  app.post('/v1/auth/apple', { config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } }, async (req) => {
    const body = parse(appleBody, req.body);
    const { session, subject, audience } = await signIn(req, 'apple', body.identityToken, {
      nonce: body.nonce,
      fullName: body.fullName,
    });

    // Keep a refresh token so the account's Apple authorisation can be revoked
    // when it is deleted. Never fails the sign-in.
    const revocation = cfg.appleRevocation && { ...cfg.appleRevocation, clientId: audience };
    if (revocation && body.authorizationCode) {
      try {
        const refresh = await exchangeAppleCode(identity.fetch, revocation, body.authorizationCode, subject, body.redirectUri);
        await db.query(
          `insert into apple_refresh_tokens (subject, client_id, refresh_token) values ($1, $3, $2)
           on conflict (provider, subject, client_id) do update set refresh_token = excluded.refresh_token`,
          [subject, encryptRefreshToken(cfg.AUTH_CODE_SECRET, `apple:${subject}`, refresh), audience],
        );
      } catch (err) {
        req.log.warn({ reason: (err as Error).message }, 'apple authorization code exchange failed');
      }
    }
    return session;
  });

  app.post('/v1/auth/google', { config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } }, async (req) => {
    const body = parse(googleBody, req.body);
    return (await signIn(req, 'google', body.idToken, { nonce: body.nonce })).session;
  });
}
