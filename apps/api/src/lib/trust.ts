// Reviewer trust weights. The formula lives in the database
// (recalculate_trust_weights, migration 0005); see docs/score.md.

import { withTransaction, type Db } from '../db.js';

// Advisory lock key, so two API instances (or the CLI) don't recalculate at once.
const TRUST_LOCK = 727275;

/**
 * Recalculates every unlocked profile's trust_weight. Returns how many rows
 * changed, or null when another recalculation holds the lock.
 */
export async function recalculateTrustWeights(db: Db): Promise<number | null> {
  return withTransaction(db, async (tx) => {
    const lock = await tx.query<{ ok: boolean }>(`select pg_try_advisory_xact_lock($1) as ok`, [TRUST_LOCK]);
    if (!lock.rows[0]?.ok) return null;
    const { rows } = await tx.query<{ changed: number }>(`select recalculate_trust_weights() as changed`);
    return rows[0]!.changed;
  });
}
