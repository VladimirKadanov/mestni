// `pnpm --filter @mestni/api trust:recalc`: recalculates reviewer trust
// weights now instead of waiting for the API's periodic job.

import { loadConfig } from './config.js';
import { createPool } from './db.js';
import { recalculateTrustWeights } from './lib/trust.js';

const db = createPool(loadConfig().DATABASE_URL);
try {
  const changed = await recalculateTrustWeights(db);
  console.log(changed === null ? 'another recalculation is running; try again later' : `done (${changed} weights changed)`);
  if (changed === null) process.exitCode = 1;
} finally {
  await db.end();
}
