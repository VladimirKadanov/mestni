import { createHash } from 'node:crypto';
import {
  createLocalJWKSet,
  decodeProtectedHeader,
  exportJWK,
  exportPKCS8,
  generateKeyPair,
  jwtVerify,
  SignJWT,
  type CryptoKey,
} from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { IdentityDeps } from '../src/lib/identity.js';
import { bearer, expectContract, setup, signIn, teardown, testConfig, type TestContext } from './helpers.js';

const APPLE_AUD = 'bg.mestni.app';
const GOOGLE_AUD = 'web-client.apps.googleusercontent.com';

let ctx: TestContext;
let appleKey: CryptoKey;
let googleKey: CryptoKey;
let strangerKey: CryptoKey;
let clientPublicKey: CryptoKey;

/** Calls the API made to Apple, and what the fake answers. */
const calls: { url: string; form: URLSearchParams }[] = [];
let answer: (url: string, form: URLSearchParams) => Promise<Response> = async () => new Response('', { status: 500 });

async function jwks(key: CryptoKey, kid: string) {
  return createLocalJWKSet({ keys: [{ ...(await exportJWK(key)), kid, alg: 'RS256', use: 'sig' }] });
}

beforeAll(async () => {
  const apple = await generateKeyPair('RS256', { extractable: true });
  const google = await generateKeyPair('RS256', { extractable: true });
  const client = await generateKeyPair('ES256', { extractable: true });
  appleKey = apple.privateKey;
  googleKey = google.privateKey;
  strangerKey = (await generateKeyPair('RS256')).privateKey;
  clientPublicKey = client.publicKey;
  const identity: IdentityDeps = {
    keys: { apple: await jwks(apple.publicKey, 'apple-1'), google: await jwks(google.publicKey, 'google-1') },
    fetch: (async (url: string, init: RequestInit) => {
      const form = new URLSearchParams(String(init.body));
      calls.push({ url, form });
      return answer(url, form);
    }) as typeof fetch,
  };
  ctx = await setup({
    identity,
    env: {
      APPLE_AUDIENCES: `${APPLE_AUD}, bg.mestni.web`,
      GOOGLE_CLIENT_IDS: `ios-client.apps.googleusercontent.com,${GOOGLE_AUD}`,
      APPLE_TEAM_ID: 'TEAM123456',
      APPLE_KEY_ID: 'KEY1234567',
      // One line with \n escapes, as in a .env file.
      APPLE_PRIVATE_KEY: (await exportPKCS8(client.privateKey)).replace(/\n/g, '\\n'),
    },
  });
});
afterAll(() => teardown(ctx));

interface TokenOpts {
  sub?: string;
  email?: string | null;
  emailVerified?: unknown;
  nonce?: string;
  iss?: string;
  aud?: string;
  exp?: number | string;
  iat?: number;
  key?: CryptoKey;
  extra?: Record<string, unknown>;
}

function token(provider: 'apple' | 'google', o: TokenOpts = {}) {
  const claims: Record<string, unknown> = { ...o.extra };
  if (o.email !== null) claims.email = o.email ?? 'someone@example.com';
  claims.email_verified = 'emailVerified' in o ? o.emailVerified : provider === 'apple' ? 'true' : true;
  if (o.nonce !== undefined) claims.nonce = o.nonce;
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid: provider === 'apple' ? 'apple-1' : 'google-1' })
    .setIssuer(o.iss ?? (provider === 'apple' ? 'https://appleid.apple.com' : 'https://accounts.google.com'))
    .setAudience(o.aud ?? (provider === 'apple' ? APPLE_AUD : GOOGLE_AUD))
    .setSubject(o.sub ?? 'sub-default')
    .setIssuedAt(o.iat ?? Math.floor(Date.now() / 1000))
    .setExpirationTime(o.exp ?? '10m')
    .sign(o.key ?? (provider === 'apple' ? appleKey : googleKey));
}

const apple = (payload: Record<string, unknown>) =>
  ctx.app.inject({ method: 'POST', url: '/v1/auth/apple', payload });
const google = (payload: Record<string, unknown>) =>
  ctx.app.inject({ method: 'POST', url: '/v1/auth/google', payload });
const sha256Hex = (s: string) => createHash('sha256').update(s).digest('hex');

describe('sign-in providers', () => {
  it('lists the configured methods', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/v1/auth/providers' });
    expectContract(res, 'GET', '/v1/auth/providers', 200);
    expect(res.json()).toEqual({ email: true, apple: true, google: true });
  });

  it('answers 503 and hides the buttons when a provider is not configured', async () => {
    const bare = await buildApp({ cfg: testConfig(), db: ctx.db, logger: false, storage: null });
    try {
      const providers = await bare.inject({ method: 'GET', url: '/v1/auth/providers' });
      expect(providers.json()).toEqual({ email: true, apple: false, google: false });
      const a = await bare.inject({
        method: 'POST',
        url: '/v1/auth/apple',
        payload: { identityToken: await token('apple') },
      });
      expectContract(a, 'POST', '/v1/auth/apple', 503);
      expect(a.json().error.code).toBe('sign_in_unavailable');
      const g = await bare.inject({ method: 'POST', url: '/v1/auth/google', payload: { idToken: await token('google') } });
      expectContract(g, 'POST', '/v1/auth/google', 503);
    } finally {
      await bare.close();
    }
  });
});

describe('Sign in with Apple', () => {
  it('creates an account with default lists and the shared name', async () => {
    const res = await apple({
      identityToken: await token('apple', { sub: 'apple-ana', email: 'Ana@PrivateRelay.AppleID.com' }),
      fullName: '  Ana Petrova  ',
    });
    expectContract(res, 'POST', '/v1/auth/apple', 200);
    const body = res.json();
    expect(body.isNewUser).toBe(true);
    expect(body.user.email).toBe('ana@privaterelay.appleid.com');
    expect(body.user.displayName).toBe('Ana Petrova');
    expect(body.user.signInMethods).toEqual(['email', 'apple']);

    const lists = await ctx.db.query(`select kind from lists where profile_id = $1 order by kind`, [body.user.id]);
    expect(lists.rows.map((r) => r.kind)).toEqual(['favorites', 'want_to_visit']);

    const me = await ctx.app.inject({ method: 'GET', url: '/v1/me', headers: bearer(body.token) });
    expectContract(me, 'GET', '/v1/me', 200);
    expect(me.json().signInMethods).toEqual(['email', 'apple']);
  });

  it('signs the same Apple account in again, without touching the name', async () => {
    const res = await apple({
      identityToken: await token('apple', { sub: 'apple-ana', email: 'ana@privaterelay.appleid.com' }),
      fullName: 'Someone Else',
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().isNewUser).toBe(false);
    expect(res.json().user.displayName).toBe('Ana Petrova');
    const { rows } = await ctx.db.query(`select count(*)::int as n from auth_identities where subject = 'apple-ana'`);
    expect(rows[0].n).toBe(1);
  });

  it('ignores a name that fails the display name rules', async () => {
    const res = await apple({
      identityToken: await token('apple', { sub: 'apple-long', email: 'long@example.com' }),
      fullName: 'x'.repeat(51),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.displayName).toBeNull();
  });

  it('accepts the raw nonce whether Apple got it raw or hashed', async () => {
    const raw = 'raw-nonce-123';
    const hashed = await apple({
      identityToken: await token('apple', { sub: 'apple-nonce', nonce: sha256Hex(raw) }),
      nonce: raw,
    });
    expect(hashed.statusCode).toBe(200);
    const plain = await apple({ identityToken: await token('apple', { sub: 'apple-nonce', nonce: raw }), nonce: raw });
    expect(plain.statusCode).toBe(200);
  });

  it('rejects a bad body', async () => {
    const res = await apple({ identityToken: await token('apple'), email: 'x@example.com' });
    expectContract(res, 'POST', '/v1/auth/apple', 400);
  });
});

describe('Sign in with Google', () => {
  it('links to the existing account with the same email, keeping its name', async () => {
    const tokenOfEmailUser = await signIn(ctx, 'ivan@example.com', 'Ivan');
    const me = (await ctx.app.inject({ method: 'GET', url: '/v1/me', headers: bearer(tokenOfEmailUser) })).json();
    expect(me.signInMethods).toEqual(['email']);

    const res = await google({ idToken: await token('google', { sub: 'g-ivan', email: 'IVAN@example.com' }) });
    expectContract(res, 'POST', '/v1/auth/google', 200);
    expect(res.json().isNewUser).toBe(false);
    expect(res.json().user.id).toBe(me.id);
    expect(res.json().user.displayName).toBe('Ivan');
    expect(res.json().user.signInMethods).toEqual(['email', 'google']);
  });

  it("doesn't use Google's name and accepts the other issuer spelling", async () => {
    const res = await google({
      idToken: await token('google', {
        sub: 'g-maria',
        email: 'maria@gmail.com',
        iss: 'accounts.google.com',
        aud: 'ios-client.apps.googleusercontent.com',
        extra: { name: 'Maria Ivanova' },
      }),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().isNewUser).toBe(true);
    expect(res.json().user.displayName).toBeNull();
  });

  it('checks the nonce as sent', async () => {
    const ok = await google({ idToken: await token('google', { sub: 'g-maria', nonce: 'n-1' }), nonce: 'n-1' });
    expect(ok.statusCode).toBe(200);
    const hashed = await google({
      idToken: await token('google', { sub: 'g-maria', nonce: sha256Hex('n-1') }),
      nonce: 'n-1',
    });
    expect(hashed.statusCode).toBe(401);
  });

  it('one account can have both providers', async () => {
    const res = await google({ idToken: await token('google', { sub: 'g-ana', email: 'ana@privaterelay.appleid.com' }) });
    expect(res.json().user.signInMethods).toEqual(['email', 'apple', 'google']);
  });
});

describe('invalid identity tokens', () => {
  const now = () => Math.floor(Date.now() / 1000);
  // [name, token, nonce the app sends]
  const cases: [string, () => Promise<string>, string?][] = [
    ['wrong audience', () => token('apple', { aud: 'com.someone.else' })],
    ['wrong issuer', () => token('apple', { iss: 'https://accounts.google.com' })],
    ['Google token at the Apple endpoint', () => token('google')],
    ['expired', () => token('apple', { iat: now() - 7200, exp: now() - 3600 })],
    ['bad signature', () => token('apple', { key: strangerKey })],
    ['nonce mismatch', () => token('apple', { nonce: sha256Hex('other') }), 'expected'],
    ['no nonce in token', () => token('apple'), 'expected'],
    ['not a JWT', async () => 'not-a-token'],
  ];
  for (const [name, make, nonce] of cases) {
    it(`rejects: ${name}`, async () => {
      const res = await apple({ identityToken: await make(), ...(nonce ? { nonce } : {}) });
      expectContract(res, 'POST', '/v1/auth/apple', 401);
      expect(res.json().error).toEqual({ code: 'invalid_token', message: 'The sign-in token is not valid' });
    });
  }

  it('rejects wrong audience at the Google endpoint', async () => {
    const res = await google({ idToken: await token('google', { aud: 'other.apps.googleusercontent.com' }) });
    expectContract(res, 'POST', '/v1/auth/google', 401);
  });

  it('needs a verified email', async () => {
    const results: [string, Awaited<ReturnType<typeof apple>>][] = [
      ['/v1/auth/google', await google({ idToken: await token('google', { sub: 'g-unverified', emailVerified: false }) })],
      ['/v1/auth/apple', await apple({ identityToken: await token('apple', { sub: 'a-unverified', emailVerified: 'false' }) })],
      ['/v1/auth/apple', await apple({ identityToken: await token('apple', { sub: 'a-no-email', email: null }) })],
    ];
    for (const [path, res] of results) {
      expectContract(res, 'POST', path, 422);
      expect(res.json().error.code).toBe('email_required');
    }
    const { rows } = await ctx.db.query(`select count(*)::int as n from auth_identities where subject like '%-unverified'`);
    expect(rows[0].n).toBe(0);
  });
});

describe('Apple token revocation', () => {
  const okExchange = (sub: string) => async (url: string) => {
    if (url.endsWith('/auth/token')) {
      const idToken = await token('apple', { sub });
      return Response.json({ access_token: 'at', token_type: 'Bearer', refresh_token: 'rt-secret', id_token: idToken });
    }
    return new Response('', { status: 200 });
  };

  it('stores the refresh token encrypted and revokes it when the account is deleted', async () => {
    calls.length = 0;
    answer = okExchange('apple-rev');
    const res = await apple({ identityToken: await token('apple', { sub: 'apple-rev', email: 'rev@example.com' }), authorizationCode: 'code-1' });
    expect(res.statusCode).toBe(200);

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://appleid.apple.com/auth/token');
    const form = calls[0]!.form;
    expect(form.get('client_id')).toBe(APPLE_AUD);
    expect(form.get('code')).toBe('code-1');
    expect(form.get('grant_type')).toBe('authorization_code');
    const secret = form.get('client_secret')!;
    expect(decodeProtectedHeader(secret)).toEqual({ alg: 'ES256', kid: 'KEY1234567' });
    const { payload } = await jwtVerify(secret, clientPublicKey, {
      issuer: 'TEAM123456',
      subject: APPLE_AUD,
      audience: 'https://appleid.apple.com',
    });
    expect(payload.exp! - payload.iat!).toBeLessThanOrEqual(600);

    const stored = await ctx.db.query(`select refresh_token from apple_refresh_tokens where subject = 'apple-rev'`);
    const blob: Buffer = stored.rows[0].refresh_token;
    expect(blob).toBeInstanceOf(Buffer);
    expect(blob.includes(Buffer.from('rt-secret'))).toBe(false);

    calls.length = 0;
    const del = await ctx.app.inject({ method: 'DELETE', url: '/v1/me', headers: bearer(res.json().token) });
    expect(del.statusCode).toBe(204);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://appleid.apple.com/auth/revoke');
    expect(calls[0]!.form.get('token')).toBe('rt-secret');
    expect(calls[0]!.form.get('token_type_hint')).toBe('refresh_token');
    expect(calls[0]!.form.get('client_id')).toBe(APPLE_AUD);
    const left = await ctx.db.query(`select 1 from auth_identities where subject = 'apple-rev'`);
    expect(left.rowCount).toBe(0);

    // The same Apple account later gets a fresh account.
    const again = await apple({ identityToken: await token('apple', { sub: 'apple-rev', email: 'rev@example.com' }) });
    expect(again.json().isNewUser).toBe(true);
  });

  it('uses the website as the client for a sign-in on the website', async () => {
    calls.length = 0;
    answer = okExchange('apple-web');
    const redirectUri = 'https://mestni.example/api/auth/callback';
    const res = await apple({
      identityToken: await token('apple', { sub: 'apple-web', email: 'web@example.com', aud: 'bg.mestni.web' }),
      authorizationCode: 'code-w',
      redirectUri,
    });
    expect(res.statusCode).toBe(200);
    const exchange = calls[0]!.form;
    expect(exchange.get('client_id')).toBe('bg.mestni.web');
    expect(exchange.get('redirect_uri')).toBe(redirectUri);
    await jwtVerify(exchange.get('client_secret')!, clientPublicKey, { subject: 'bg.mestni.web' });

    calls.length = 0;
    await ctx.app.inject({ method: 'DELETE', url: '/v1/me', headers: bearer(res.json().token) });
    expect(calls[0]!.url).toBe('https://appleid.apple.com/auth/revoke');
    expect(calls[0]!.form.get('client_id')).toBe('bg.mestni.web');
  });

  it('revokes both the app and the website when someone used both', async () => {
    answer = okExchange('apple-both');
    const sign = async (aud: string) =>
      apple({ identityToken: await token('apple', { sub: 'apple-both', email: 'both@example.com', aud }), authorizationCode: aud });
    await sign(APPLE_AUD);
    await sign('bg.mestni.web');
    const res = await sign('bg.mestni.web'); // again: replaces its own token only

    calls.length = 0;
    await ctx.app.inject({ method: 'DELETE', url: '/v1/me', headers: bearer(res.json().token) });
    expect(calls.map((c) => [c.url, c.form.get('client_id')]).sort()).toEqual(
      [APPLE_AUD, 'bg.mestni.web'].map((id) => ['https://appleid.apple.com/auth/revoke', id]).sort(),
    );
  });

  it('signs in even when the code exchange fails or is for another account', async () => {
    answer = async () => new Response('{"error":"invalid_grant"}', { status: 400 });
    const failed = await apple({ identityToken: await token('apple', { sub: 'apple-x', email: 'x@example.com' }), authorizationCode: 'bad' });
    expect(failed.statusCode).toBe(200);

    answer = okExchange('somebody-else');
    const mismatched = await apple({ identityToken: await token('apple', { sub: 'apple-x', email: 'x@example.com' }), authorizationCode: 'c' });
    expect(mismatched.statusCode).toBe(200);
    const { rows } = await ctx.db.query(`select 1 from apple_refresh_tokens where subject = 'apple-x'`);
    expect(rows).toHaveLength(0);
  });

  it('deletes the account even when revocation fails', async () => {
    answer = okExchange('apple-y');
    const res = await apple({ identityToken: await token('apple', { sub: 'apple-y', email: 'y@example.com' }), authorizationCode: 'c' });
    answer = async () => {
      throw new Error('network down');
    };
    const del = await ctx.app.inject({ method: 'DELETE', url: '/v1/me', headers: bearer(res.json().token) });
    expect(del.statusCode).toBe(204);
    expect(calls.at(-1)!.url).toBe('https://appleid.apple.com/auth/revoke');
    const left = await ctx.db.query(`select 1 from profiles where email = 'y@example.com'`);
    expect(left.rowCount).toBe(0);
  });
});
