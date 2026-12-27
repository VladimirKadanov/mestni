import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import type { FastifyInstance, FastifyServerOptions, LightMyRequestResponse } from 'fastify';
import { expect } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { buildApp, OPENAPI_PATH } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createPool, type Db } from '../src/db.js';
import { runMigrations } from '../src/migrate.js';
import type { StripeGateway } from '../src/lib/stripe.js';
import type { IdentityDeps } from '../src/lib/identity.js';
import { MemoryStorage, type ObjectStorage } from '../src/lib/storage.js';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://mestni:mestni@localhost:5432/mestni_test';

export interface TestContext {
  app: FastifyInstance;
  db: Db;
  sentCodes: Map<string, string>;
  /** Notices (moderation emails) in send order. */
  sentNotices: { to: string; subject: string; text: string }[];
  /** In-memory photo storage (null when set up without storage). */
  storage: MemoryStorage | null;
}

/**
 * Fresh schema + app with a mailer that records codes instead of sending them
 * and in-memory photo storage (pass `storage: null` for an app without it).
 */
export async function setup(
  opts: {
    storage?: MemoryStorage | null;
    env?: Record<string, string>;
    logger?: FastifyServerOptions['logger'];
    identity?: IdentityDeps;
    stripe?: StripeGateway | null;
  } = {},
): Promise<TestContext> {
  const db = createPool(TEST_DATABASE_URL);
  await db.query('drop schema if exists public cascade; create schema public;');
  await runMigrations(db, () => {});
  const cfg = testConfig(opts.env);
  const sentCodes = new Map<string, string>();
  const sentNotices: TestContext['sentNotices'] = [];
  const storage = opts.storage === undefined ? new MemoryStorage() : opts.storage;
  const app = await buildApp({
    cfg,
    db,
    storage: storage satisfies ObjectStorage | null,
    identity: opts.identity ?? noIdentityKeys,
    stripe: opts.stripe ?? null,
    logger: opts.logger ?? false,
    mailer: {
      async sendSignInCode(to, code) {
        sentCodes.set(to, code);
      },
      async sendNotice(to, notice) {
        sentNotices.push({ to, ...notice });
      },
    },
  });
  await app.ready();
  return { app, db, sentCodes, sentNotices, storage };
}

export function testConfig(env: Record<string, string> = {}) {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: TEST_DATABASE_URL,
    AUTH_CODE_SECRET: 'test-secret-test-secret',
    AUTH_TEST_ACCOUNTS: 'review@mestni.test:123456',
    RATE_LIMIT_ENABLED: 'false',
    CORS_ORIGINS: 'http://localhost:8081',
    ...env,
  });
}

// Tests never reach Apple or Google.
const offline = async (): Promise<never> => {
  throw new Error('no network in tests');
};
const noIdentityKeys: IdentityDeps = { keys: { apple: offline, google: offline }, fetch: offline };

export async function teardown(ctx: TestContext) {
  await ctx.app.close();
  await ctx.db.end();
}

/** Signs in through the real email-code flow and returns the bearer token. */
export async function signIn(ctx: TestContext, email: string, displayName?: string): Promise<string> {
  await ctx.app.inject({ method: 'POST', url: '/v1/auth/email/start', payload: { email } });
  const code = ctx.sentCodes.get(email.toLowerCase());
  const res = await ctx.app.inject({ method: 'POST', url: '/v1/auth/email/verify', payload: { email, code } });
  expect(res.statusCode).toBe(200);
  const token = res.json().token as string;
  if (displayName) {
    await ctx.app.inject({
      method: 'PATCH',
      url: '/v1/me',
      headers: { authorization: `Bearer ${token}` },
      payload: { displayName },
    });
  }
  return token;
}

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

export async function insertVenue(
  db: Db,
  v: { name: string; nameLatin?: string; lat?: number; lng?: number; city?: string; cuisines?: string[]; status?: string },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into restaurants (city_id, name, name_latin, location, status)
     select id, $2, $3, st_makepoint($5, $4)::geography, $6 from cities where slug = $1
     returning id`,
    [v.city ?? 'sofia', v.name, v.nameLatin ?? null, v.lat ?? 42.6977, v.lng ?? 23.3219, v.status ?? 'active'],
  );
  const id = rows[0]!.id;
  if (v.cuisines?.length) {
    await db.query(
      `insert into restaurant_cuisines (restaurant_id, cuisine_id) select $1, id from cuisines where slug = any($2)`,
      [id, v.cuisines],
    );
  }
  return id;
}

/** A multipart/form-data body with one file part. */
export function multipartFile(
  data: Buffer,
  { field = 'file', filename = 'photo.jpg', contentType = 'image/jpeg' } = {},
): { payload: Buffer; headers: Record<string, string> } {
  const boundary = '----mestni-test-boundary';
  const payload = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${filename}"\r\n` +
        `Content-Type: ${contentType}\r\n\r\n`,
    ),
    data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

/** Adds a published review by a new user, for score and ranking tests. */
export async function insertReview(db: Db, venueId: string, rating: number, email: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `with p as (insert into profiles (email, display_name) values ($1::text, $1::text) on conflict (email) do update set email = excluded.email returning id)
     insert into reviews (restaurant_id, profile_id, rating, visited_on) select $2, id, $3, '2026-11-01' from p returning id`,
    [email, venueId, rating],
  );
  return rows[0]!.id;
}

// ---------------------------------------------------------------------------
// Contract check: every response a test looks at must match openapi.yaml.
// ---------------------------------------------------------------------------

const spec = parseYaml(readFileSync(OPENAPI_PATH, 'utf8'));
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats.default(ajv);
ajv.addSchema({ ...spec, $id: 'openapi' });

const pointer = (s: string) => encodeURIComponent(s.replace(/~/g, '~0').replace(/\//g, '~1'));

export function expectContract(
  res: LightMyRequestResponse,
  method: string,
  path: string,
  status = res.statusCode,
) {
  expect(res.statusCode).toBe(status);
  const op = spec.paths[path]?.[method.toLowerCase()];
  expect(op, `${method} ${path} is not in openapi.yaml`).toBeTruthy();
  let response = op.responses[String(status)];
  expect(response, `${method} ${path} has no ${status} response in openapi.yaml`).toBeTruthy();
  let ref = `openapi#/paths/${pointer(path)}/${method.toLowerCase()}/responses/${status}`;
  if (response.$ref) {
    ref = `openapi${response.$ref.replace(/^#/, '#')}`;
    response = spec.components.responses[response.$ref.split('/').pop()];
  }
  const schema = response.content?.['application/json']?.schema;
  if (!schema) {
    expect(res.body).toBe('');
    return;
  }
  const validate = ajv.getSchema(`${ref}/content/application~1json/schema`);
  expect(validate, `no schema at ${ref}`).toBeTruthy();
  const ok = validate!(res.json());
  expect(ok, JSON.stringify(validate!.errors, null, 2)).toBe(true);
}
