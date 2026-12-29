// Sign in with Apple / Google: identity token checks, Apple token exchange and
// revocation, and encryption of the stored Apple refresh token.

import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { createRemoteJWKSet, decodeJwt, importPKCS8, jwtVerify, SignJWT, type CryptoKey, type JWTVerifyGetKey } from 'jose';
import type { FastifyBaseLogger } from 'fastify';
import type { AppleRevocationConfig, Config } from '../config.js';
import { safeEqual } from './tokens.js';

export type Provider = 'apple' | 'google';

/** Injected so tests can use their own keys and never call Apple or Google. */
export interface IdentityDeps {
  keys: Record<Provider, JWTVerifyGetKey>;
  /** HTTP client for Apple's token and revoke endpoints. */
  fetch: typeof fetch;
}

const APPLE_ISSUER = 'https://appleid.apple.com';
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export function defaultIdentityDeps(): IdentityDeps {
  // Keys are fetched on first use and cached (jose: 10 min max age, refetch on unknown kid).
  return {
    keys: {
      apple: createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys')),
      google: createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs')),
    },
    fetch: globalThis.fetch,
  };
}

/** The token is unusable; `reason` is for the log only, never for the client. */
export class InvalidIdentityToken extends Error {}
export class EmailMissing extends Error {}

export interface VerifiedIdentity {
  subject: string;
  email: string;
  /** Which of our clients the token was issued to: the app, or the website. */
  audience: string;
}

const sha256Hex = (s: string) => createHash('sha256').update(s).digest('hex');

/**
 * Checks signature, issuer, audience, expiry and (if the app sent one) nonce.
 * The app sends its raw nonce; the token may carry it raw or, for Apple, as
 * its SHA-256 hex (what the app passed to Apple when it hashes the nonce).
 */
export async function verifyIdentityToken(
  provider: Provider,
  token: string,
  opts: { audiences: string[]; nonce?: string; keys: JWTVerifyGetKey },
): Promise<VerifiedIdentity> {
  let payload;
  try {
    ({ payload } = await jwtVerify(token, opts.keys, {
      issuer: provider === 'apple' ? APPLE_ISSUER : GOOGLE_ISSUERS,
      audience: opts.audiences,
      // Both providers sign with RS256.
      algorithms: ['RS256'],
      requiredClaims: ['sub', 'exp', 'iat'],
      clockTolerance: 30,
    }));
  } catch (err) {
    const code = (err as { code?: string }).code;
    throw new InvalidIdentityToken(code ? `${code}: ${(err as Error).message}` : 'token could not be verified');
  }
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 255) {
    throw new InvalidIdentityToken('bad sub claim');
  }
  if (opts.nonce !== undefined) {
    const claim = payload.nonce;
    const accepted = provider === 'apple' ? [opts.nonce, sha256Hex(opts.nonce)] : [opts.nonce];
    if (typeof claim !== 'string' || !accepted.some((n) => safeEqual(n, claim))) {
      throw new InvalidIdentityToken('nonce mismatch');
    }
  }
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const verified = payload.email_verified === true || payload.email_verified === 'true';
  if (!email || email.length > 254 || !verified) throw new EmailMissing();
  const audience = opts.audiences.find((a) => (Array.isArray(payload.aud) ? payload.aud.includes(a) : payload.aud === a))!;
  return { subject: payload.sub, email, audience };
}

// ---------------------------------------------------------------------------
// Apple refresh tokens (for revocation at account deletion)
// ---------------------------------------------------------------------------

/** Separate key from the code-hashing secret, derived with its own info string. */
function refreshTokenKey(secret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, '', 'mestni apple refresh token v1', 32));
}

/** AES-256-GCM; the identity (provider:subject) is bound in as associated data. */
export function encryptRefreshToken(secret: string, aad: string, token: string): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', refreshTokenKey(secret), iv);
  cipher.setAAD(Buffer.from(aad));
  const data = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
}

export function decryptRefreshToken(secret: string, aad: string, blob: Buffer): string {
  const decipher = createDecipheriv('aes-256-gcm', refreshTokenKey(secret), blob.subarray(0, 12));
  decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(blob.subarray(12, 28));
  return Buffer.concat([decipher.update(blob.subarray(28)), decipher.final()]).toString('utf8');
}

const keyCache = new Map<string, Promise<CryptoKey>>();

/** The client secret Apple wants: an ES256 JWT signed with the team's key. */
export async function appleClientSecret(cfg: AppleRevocationConfig): Promise<string> {
  let key = keyCache.get(cfg.privateKey);
  if (!key) {
    key = importPKCS8(cfg.privateKey, 'ES256');
    keyCache.set(cfg.privateKey, key);
  }
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: cfg.keyId })
    .setIssuer(cfg.teamId)
    .setSubject(cfg.clientId)
    .setAudience(APPLE_ISSUER)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(await key);
}

async function postForm(http: typeof fetch, url: string, form: Record<string, string>): Promise<Response> {
  return http(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
    signal: AbortSignal.timeout(10_000),
  });
}

/**
 * Exchanges the one-time authorization code for a refresh token. `cfg.clientId`
 * must be the client the code was issued to; a code from the website also needs
 * the return URL it was sent to.
 * Throws on any failure; the caller logs it and signs the user in anyway.
 */
export async function exchangeAppleCode(
  http: typeof fetch,
  cfg: AppleRevocationConfig,
  code: string,
  subject: string,
  redirectUri?: string,
): Promise<string> {
  const res = await postForm(http, `${APPLE_ISSUER}/auth/token`, {
    client_id: cfg.clientId,
    client_secret: await appleClientSecret(cfg),
    code,
    grant_type: 'authorization_code',
    ...(redirectUri ? { redirect_uri: redirectUri } : {}),
  });
  if (!res.ok) throw new Error(`Apple token endpoint answered ${res.status}`);
  const body = (await res.json()) as { refresh_token?: unknown; id_token?: unknown };
  if (typeof body.refresh_token !== 'string' || !body.refresh_token) throw new Error('no refresh_token in answer');
  // The code must belong to the account that just signed in. The id_token
  // comes straight from Apple over TLS, so decoding is enough here.
  if (typeof body.id_token !== 'string' || decodeJwt(body.id_token).sub !== subject) {
    throw new Error('authorization code is for a different Apple account');
  }
  return body.refresh_token;
}

export async function revokeAppleToken(http: typeof fetch, cfg: AppleRevocationConfig, refreshToken: string) {
  const res = await postForm(http, `${APPLE_ISSUER}/auth/revoke`, {
    client_id: cfg.clientId,
    client_secret: await appleClientSecret(cfg),
    token: refreshToken,
    token_type_hint: 'refresh_token',
  });
  if (!res.ok) throw new Error(`Apple revoke endpoint answered ${res.status}`);
}

/** Revokes each stored token; failures are logged, never thrown. */
export async function revokeAppleTokens(
  cfg: Config,
  identity: IdentityDeps,
  tokens: { subject: string; refresh_token: Buffer; refresh_client_id: string | null }[],
  log: FastifyBaseLogger,
) {
  for (const t of tokens) {
    if (!cfg.appleRevocation) {
      log.warn('stored Apple token not revoked: APPLE_TEAM_ID / KEY_ID / PRIVATE_KEY are not set');
      return;
    }
    try {
      const refresh = decryptRefreshToken(cfg.AUTH_CODE_SECRET, `apple:${t.subject}`, t.refresh_token);
      const clientId = t.refresh_client_id ?? cfg.appleRevocation.clientId;
      await revokeAppleToken(identity.fetch, { ...cfg.appleRevocation, clientId }, refresh);
    } catch (err) {
      log.warn({ reason: (err as Error).message }, 'could not revoke Apple token');
    }
  }
}
