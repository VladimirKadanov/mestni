import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, { type FastifyServerOptions } from 'fastify';
import { parse as parseYaml } from 'yaml';
import type { Config } from './config.js';
import type { Db } from './db.js';
import { createMailer, type Mailer } from './lib/email.js';
import { registerErrorHandler } from './lib/errors.js';
import { defaultIdentityDeps, type IdentityDeps } from './lib/identity.js';
import { photoUrlBuilder } from './lib/serialize.js';
import { createStorage, type ObjectStorage } from './lib/storage.js';
import { createStripeGateway, type StripeGateway } from './lib/stripe.js';
import { registerAuth } from './plugins/auth.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes, CODE_TTL_SEC } from './routes/auth.js';
import { billingRoutes } from './routes/billing.js';
import { claimRoutes } from './routes/claims.js';
import { identityRoutes } from './routes/identity.js';
import { listRoutes } from './routes/lists.js';
import { meRoutes } from './routes/me.js';
import { offerRoutes } from './routes/offers.js';
import { ownerRoutes } from './routes/owners.js';
import { photoRoutes } from './routes/photos.js';
import { planRoutes } from './routes/plans.js';
import { rankingRoutes } from './routes/rankings.js';
import { referenceRoutes } from './routes/reference.js';
import { reservationRoutes } from './routes/reservations.js';
import { reviewRoutes } from './routes/reviews.js';
import { statsRoutes } from './routes/stats.js';
import { venuePhotoRoutes } from './routes/venue-photos.js';
import { venueRoutes } from './routes/venues.js';

export const OPENAPI_PATH = fileURLToPath(new URL('../../../packages/api-contract/openapi.yaml', import.meta.url));

export interface AppDeps {
  cfg: Config;
  db: Db;
  mailer?: Mailer;
  /** Defaults to S3 from the config (null if not configured). Tests pass MemoryStorage. */
  storage?: ObjectStorage | null;
  /** Defaults to Apple's and Google's published keys. Tests pass their own keys and HTTP client. */
  identity?: IdentityDeps;
  /** Defaults to Stripe from the config (null if not configured). Tests pass a fake. */
  stripe?: StripeGateway | null;
  logger?: FastifyServerOptions['logger'];
}

export async function buildApp({ cfg, db, mailer, storage, identity, stripe, logger }: AppDeps) {
  const app = Fastify({
    logger: logger ?? { level: cfg.LOG_LEVEL, redact: ['req.headers.authorization'] },
    trustProxy: cfg.TRUST_PROXY,
    bodyLimit: 64 * 1024,
  });

  registerErrorHandler(app);

  await app.register(cors, {
    origin: cfg.CORS_ORIGINS ? cfg.CORS_ORIGINS.split(',').map((s) => s.trim()) : false,
    // The default is GET, HEAD, POST only; PATCH /v1/me, PATCH and DELETE on
    // reviews, PUT on list items and DELETE /v1/me need preflight approval in
    // browsers (Expo web).
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  await app.register(rateLimit, {
    global: true,
    allowList: () => !cfg.RATE_LIMIT_ENABLED,
    max: 300,
    timeWindow: '1 minute',
    enableDraftSpec: false,
  });

  // Photo uploads: one file per request, nothing else in the form.
  await app.register(multipart, {
    limits: { fileSize: cfg.PHOTO_MAX_BYTES, files: 1, fields: 0, parts: 1, fieldSize: 1024, headerPairs: 20 },
  });

  // Serve the contract and an explorer at /docs.
  const spec = parseYaml(readFileSync(OPENAPI_PATH, 'utf8')) as Record<string, unknown>;
  await app.register(swagger, { mode: 'static', specification: { document: spec as never } });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  registerAuth(app, db);

  app.get('/v1/health', async () => {
    await db.query('select 1');
    return { status: 'ok' };
  });

  const deps = {
    db,
    cfg,
    mailer: mailer ?? createMailer(cfg, app.log, CODE_TTL_SEC / 60),
    storage: storage === undefined ? createStorage(cfg) : storage,
    photoUrls: photoUrlBuilder(cfg.PUBLIC_BASE_URL),
    identity: identity ?? defaultIdentityDeps(),
    stripe: stripe === undefined ? (cfg.stripe ? createStripeGateway(cfg.stripe) : null) : stripe,
  };
  authRoutes(app, deps);
  identityRoutes(app, deps);
  meRoutes(app, deps);
  referenceRoutes(app, deps);
  venueRoutes(app, deps);
  reviewRoutes(app, deps);
  photoRoutes(app, deps);
  listRoutes(app, deps);
  rankingRoutes(app, deps);
  adminRoutes(app, deps);
  claimRoutes(app, deps);
  ownerRoutes(app, deps);
  venuePhotoRoutes(app, deps);
  statsRoutes(app, deps);
  planRoutes(app, deps);
  offerRoutes(app, deps);
  billingRoutes(app, deps);
  reservationRoutes(app, deps);

  return app;
}
