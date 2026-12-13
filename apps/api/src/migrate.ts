import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Db } from './db.js';

export const MIGRATIONS_DIR = fileURLToPath(new URL('../migrations/', import.meta.url));

/**
 * Applies migrations/*.sql in name order, each in its own transaction, and
 * records them in schema_migrations. Applied files must never be edited;
 * add a new file instead.
 */
export async function runMigrations(db: Db, log: (msg: string) => void = console.log): Promise<string[]> {
  const client = await db.connect();
  try {
    // One migrator at a time, even with several API containers starting.
    await client.query(`select pg_advisory_lock(727274)`);
    await client.query(
      `create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`,
    );
    const applied = new Set(
      (await client.query<{ name: string }>(`select name from schema_migrations`)).rows.map((r) => r.name),
    );
    const files = readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    const ran: string[] = [];
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = readFileSync(`${MIGRATIONS_DIR}${file}`, 'utf8');
      await client.query('begin');
      try {
        await client.query(sql);
        await client.query(`insert into schema_migrations (name) values ($1)`, [file]);
        await client.query('commit');
      } catch (err) {
        await client.query('rollback');
        throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
      }
      log(`applied migration ${file}`);
      ran.push(file);
    }
    return ran;
  } finally {
    await client.query(`select pg_advisory_unlock(727274)`).catch(() => {});
    client.release();
  }
}

// `pnpm migrate`
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { loadConfig } = await import('./config.js');
  const { createPool } = await import('./db.js');
  const db = createPool(loadConfig().DATABASE_URL);
  const ran = await runMigrations(db);
  console.log(ran.length ? `done (${ran.length} applied)` : 'already up to date');
  await db.end();
}
