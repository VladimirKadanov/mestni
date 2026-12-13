import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, { type FastifyServerOptions } from 'fastify';
import { parse as parseYaml } from 'yaml';
import type { Config } from './config.js';
import type { Db } from './db.js';
import { createMailer, type Mailer } from './lib/email.js';
import { registerErrorHandler } from './lib/errors.js';
import { registerAuth } from './plugins/auth.js';
import { authRoutes, CODE_TTL_SEC } from './routes/auth.js';
import { meRoutes } from './routes/me.js';
import { referenceRoutes } from './routes/reference.js';
import { reviewRoutes } from './routes/reviews.js';
import { venueRoutes } from './routes/venues.js';

export const OPENAPI_PATH = fileURLToPath(new URL('../../../packages/api-contract/openapi.yaml', import.meta.url));

export interface AppDeps {
  cfg: Config;
  db: Db;
  mailer?: Mailer;
  logger?: FastifyServerOptions['logger'];
}

export async function buildApp({ cfg, db, mailer, logger }: AppDeps) {
  const app = Fastify({
    logger: logger ?? { level: cfg.LOG_LEVEL, redact: ['req.headers.authorization'] },
    trustProxy: cfg.TRUST_PROXY,
    bodyLimit: 64 * 1024,
  });

  registerErrorHandler(app);

  await app.register(cors, {
    origin: cfg.CORS_ORIGINS ? cfg.CORS_ORIGINS.split(',').map((s) => s.trim()) : false,
    // The default is GET, HEAD, POST only; PATCH /v1/me, PATCH and DELETE on
    // reviews and DELETE /v1/me need preflight approval in browsers (Expo web).
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE'],
  });
  await app.register(rateLimit, {
    global: true,
    allowList: () => !cfg.RATE_LIMIT_ENABLED,
    max: 300,
    timeWindow: '1 minute',
    enableDraftSpec: false,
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

  const deps = { db, cfg, mailer: mailer ?? createMailer(cfg, app.log, CODE_TTL_SEC / 60) };
  authRoutes(app, deps);
  meRoutes(app, deps);
  referenceRoutes(app, deps);
  venueRoutes(app, deps);
  reviewRoutes(app, deps);

  return app;
}
