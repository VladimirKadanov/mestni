import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool } from './db.js';
import { runMigrations } from './migrate.js';
import { ensureBucket } from './lib/storage.js';
import { pruneAuthData } from './routes/auth.js';

const cfg = loadConfig();
const db = createPool(cfg.DATABASE_URL);
const app = await buildApp({ cfg, db });

if (cfg.NODE_ENV === 'production' && !cfg.TRUST_PROXY) {
  app.log.warn(
    'TRUST_PROXY=false in production: behind a reverse proxy every user shares one IP for rate limits. ' +
      'Set TRUST_PROXY=true when the API is only reachable through the proxy.',
  );
}

if (process.env.MIGRATE_ON_START !== 'false') {
  await runMigrations(db, (msg) => app.log.info(msg));
}
await ensureBucket(cfg, app.log);

// Hourly clean-up of used or expired sign-in codes and expired sessions.
const cleanup = setInterval(() => {
  pruneAuthData(db).catch((err: unknown) => app.log.error({ err }, 'auth clean-up failed'));
}, 60 * 60 * 1000);
cleanup.unref();

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  await db.end();
  process.exit(0);
};
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

await app.listen({ host: cfg.HOST, port: cfg.PORT });
