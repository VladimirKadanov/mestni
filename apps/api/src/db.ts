import pg from 'pg';

// Return `date` columns as 'YYYY-MM-DD' strings instead of JS Dates in local time.
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);
// numeric -> number (scores and weights are small).
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => Number(v));
// bigint counts -> number.
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => Number(v));

export type Db = pg.Pool;
export type Queryable = pg.Pool | pg.PoolClient;

export function createPool(connectionString: string): Db {
  return new pg.Pool({ connectionString, max: 10 });
}

export async function withTransaction<T>(db: Db, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('begin');
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (err) {
    await client.query('rollback');
    throw err;
  } finally {
    client.release();
  }
}
