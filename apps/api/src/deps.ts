import type { Config } from './config.js';
import type { Db } from './db.js';
import type { IdentityDeps } from './lib/identity.js';
import type { PhotoUrls } from './lib/serialize.js';
import type { ObjectStorage } from './lib/storage.js';
import type { StripeGateway } from './lib/stripe.js';

/** What route modules get from buildApp. */
export interface RouteDeps {
  db: Db;
  cfg: Config;
  /** null when S3 is not configured: uploads answer 503, the rest works. */
  storage: ObjectStorage | null;
  photoUrls: PhotoUrls;
  /** Provider keys and HTTP client for Sign in with Apple / Google. */
  identity: IdentityDeps;
  /** null when card payments are not configured. */
  stripe: StripeGateway | null;
}
