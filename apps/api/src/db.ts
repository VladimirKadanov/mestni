import pg from 'pg';

// Return `date` columns as 'YYYY-MM-DD' strings instead of JS Dates in local time.
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);
// numeric -> number (scores and weights are small).
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => Number(v));
// bigint counts -> number.
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => Number(v));

export type Db = pg.Pool;
export type Queryable = pg.Pool | pg.PoolClient;

export function createPool(connectionString: string, onError: (err: Error) => void = () => {}): Db {
  const db = new pg.Pool({ connectionString, max: 10 });
  // A connection that breaks (Postgres restarting) is an 'error' event, and
  // one nobody listens to would end the process. The query that was running
  // fails by itself; an idle connection is replaced by the pool.
  db.on('error', onError);
  db.on('connect', (client) => client.on('error', () => {}));
  return db;
}

export async function withTransaction<T>(db: Db, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  let broken: Error | undefined;
  try {
    await client.query('begin');
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (err) {
    // Report what went wrong first, and don't reuse a connection that can't even roll back.
    await client.query('rollback').catch((e: Error) => (broken = e));
    throw err;
  } finally {
    client.release(broken);
  }
}
