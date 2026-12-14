// `pnpm --filter @mestni/api claims:purge`: deletes claim proof images (and
// claims that no longer back an ownership) past claim_proof_retention_days.
// Safe to run any time; see docs/operations.md.

import { loadConfig } from './config.js';
import { createPool } from './db.js';
import { purgeOldClaimProofs } from './lib/claims.js';
import { createStorage } from './lib/storage.js';

const cfg = loadConfig();
const storage = createStorage(cfg);
if (!storage) {
  // Without storage the rows would be marked deleted while the files stay.
  console.error('S3_* settings are missing: set them so the proof files can be deleted');
  process.exit(1);
}
const db = createPool(cfg.DATABASE_URL);
try {
  const result = await purgeOldClaimProofs(db, storage);
  console.log(`deleted ${result.proofsDeleted} proof images and ${result.claimsDeleted} old claims`);
} finally {
  await db.end();
}
