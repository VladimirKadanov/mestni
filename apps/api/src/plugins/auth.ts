import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db } from '../db.js';
import { unauthorized } from '../lib/errors.js';
import { hashSessionToken } from '../lib/tokens.js';

export interface AuthUser {
  profileId: string;
  sessionId: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthUser | null;
  }
}

/** Resolves the bearer token (if any) on every request into `request.auth`. */
export function registerAuth(app: FastifyInstance, db: Db) {
  app.decorateRequest('auth', null);
  app.addHook('onRequest', async (req) => {
    const header = req.headers.authorization;
    if (!header) return;
    const match = /^Bearer\s+(\S+)$/i.exec(header);
    if (!match) throw unauthorized();
    const { rows } = await db.query<{ id: string; profile_id: string }>(
      `update sessions set last_used_at = now()
        where token_hash = $1 and expires_at > now()
        returning id, profile_id`,
      [hashSessionToken(match[1]!)],
    );
    const row = rows[0];
    // A token that is sent but invalid is an error even on public routes, so
    // the app learns it has to sign in again.
    if (!row) throw unauthorized();
    req.auth = { profileId: row.profile_id, sessionId: row.id };
  });
}

export function requireAuth(req: FastifyRequest): AuthUser {
  if (!req.auth) throw unauthorized();
  return req.auth;
}
