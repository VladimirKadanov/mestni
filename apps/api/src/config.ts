import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().default(3000),
  LOG_LEVEL: z.string().default('info'),
  DATABASE_URL: z.string().min(1),
  // Secret used to hash sign-in codes. Any long random string.
  AUTH_CODE_SECRET: z.string().min(16),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(180),
  // Comma-separated "email:code" pairs that always sign in with a fixed code,
  // e.g. for the App Store / Play review account. Leave empty normally.
  AUTH_TEST_ACCOUNTS: z.string().default(''),
  // console = print codes to the log (development); smtp = send real mail.
  EMAIL_TRANSPORT: z.enum(['console', 'smtp']).default('console'),
  SMTP_URL: z.string().optional(),
  EMAIL_FROM: z.string().default('Mestni <no-reply@mestni.app>'),
  // Where users write back, e.g. to object to a moderation decision. Set as
  // Reply-To on moderation emails and named in their text.
  CONTACT_EMAIL: z.email().default('contact@mestni.app'),
  // Where the public terms of use live (site/ in the repo); Bulgarian at the
  // root, English under /en/.
  LEGAL_BASE_URL: z
    .url({ protocol: /^https$/ })
    .default('https://vladimirkadanov.github.io/mestni')
    .transform((v) => v.replace(/\/+$/, '')),
  CORS_ORIGINS: z.string().default(''),
  TRUST_PROXY: bool.default(false),
  // Per-IP request limits. Only turn off in tests.
  RATE_LIMIT_ENABLED: bool.default(true),
  // Origin the API is reachable at from the app, e.g. https://api.mestni.app.
  // Used to build absolute photo URLs; empty = path-absolute URLs (/v1/photos/...).
  PUBLIC_BASE_URL: z
    .union([z.literal(''), z.url({ protocol: /^https?$/ })])
    .default('')
    .transform((v) => v.replace(/\/+$/, '')),
  // S3-compatible storage for review photos. Without it, uploads answer 503
  // and everything else keeps working.
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('eu-central-1'),
  S3_BUCKET: z.string().default('mestni-photos'),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  // Largest accepted photo upload, in bytes (default 10 MB).
  PHOTO_MAX_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
  // How often to recalculate reviewer trust weights (docs/score.md); 0 = never.
  TRUST_RECALC_INTERVAL_MINUTES: z.coerce.number().int().min(0).default(360),
  // Sign in with Apple / Google: comma-separated audiences whose identity
  // tokens are accepted. Empty = that button is hidden and the endpoint answers 503.
  APPLE_AUDIENCES: z.string().default(''),
  GOOGLE_CLIENT_IDS: z.string().default(''),
  // Optional, for revoking Apple tokens when an account is deleted (Apple
  // requires it). All three or none.
  APPLE_TEAM_ID: z.string().default(''),
  APPLE_KEY_ID: z.string().default(''),
  APPLE_PRIVATE_KEY: z.string().default(''),
  // The app's bundle id; defaults to the first of APPLE_AUDIENCES.
  APPLE_CLIENT_ID: z.string().default(''),
  // Origin of the website, e.g. https://mestni.app. Stripe sends people back
  // there, and only there.
  WEB_BASE_URL: z
    .union([z.literal(''), z.url({ protocol: /^https?$/ })])
    .default('')
    .transform((v) => v.replace(/\/+$/, '')),
  // Card payments for venue plans. All three (and WEB_BASE_URL) or none.
  STRIPE_SECRET_KEY: z.string().default(''),
  STRIPE_WEBHOOK_SECRET: z.string().default(''),
  STRIPE_PRODUCT_ID: z.string().default(''),
  // Let Stripe Tax add VAT; needs tax registrations set up in Stripe first.
  STRIPE_AUTOMATIC_TAX: bool.default(false),
});

export interface StripeConfig {
  secretKey: string;
  webhookSecret: string;
  productId: string;
  automaticTax: boolean;
}

export interface AppleRevocationConfig {
  teamId: string;
  keyId: string;
  /** PEM (PKCS#8), with real newlines. */
  privateKey: string;
  clientId: string;
}

export type Config = z.infer<typeof schema> & {
  testAccounts: Map<string, string>;
  appleAudiences: string[];
  googleClientIds: string[];
  /** null when the APPLE_TEAM_ID / KEY_ID / PRIVATE_KEY trio is not set. */
  appleRevocation: AppleRevocationConfig | null;
  /** null when card payments are not set up. */
  stripe: StripeConfig | null;
};

const list = (v: string) => v.split(',').map((s) => s.trim()).filter(Boolean);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n  ');
    throw new Error(`Invalid configuration:\n  ${issues}`);
  }
  const cfg = parsed.data;
  if (cfg.EMAIL_TRANSPORT === 'smtp' && !cfg.SMTP_URL) {
    throw new Error('Invalid configuration: SMTP_URL is required when EMAIL_TRANSPORT=smtp');
  }
  if (cfg.NODE_ENV === 'production' && cfg.EMAIL_TRANSPORT === 'console') {
    // Would send no email and write every sign-in code to the logs.
    throw new Error('Invalid configuration: EMAIL_TRANSPORT=console is not allowed in production; use smtp');
  }
  const testAccounts = new Map<string, string>();
  for (const pair of cfg.AUTH_TEST_ACCOUNTS.split(',').map((s) => s.trim()).filter(Boolean)) {
    const idx = pair.lastIndexOf(':');
    const email = pair.slice(0, idx).toLowerCase();
    const code = pair.slice(idx + 1);
    if (idx <= 0 || !/^\d{6}$/.test(code)) {
      throw new Error(`Invalid AUTH_TEST_ACCOUNTS entry: ${pair}`);
    }
    testAccounts.set(email, code);
  }
  const appleAudiences = list(cfg.APPLE_AUDIENCES);
  const googleClientIds = list(cfg.GOOGLE_CLIENT_IDS);
  let appleRevocation: AppleRevocationConfig | null = null;
  const trio = [cfg.APPLE_TEAM_ID, cfg.APPLE_KEY_ID, cfg.APPLE_PRIVATE_KEY].filter(Boolean).length;
  if (trio === 3) {
    const clientId = cfg.APPLE_CLIENT_ID || appleAudiences[0];
    if (!clientId) {
      throw new Error('Invalid configuration: APPLE_CLIENT_ID or APPLE_AUDIENCES is needed for Apple token revocation');
    }
    appleRevocation = {
      teamId: cfg.APPLE_TEAM_ID,
      keyId: cfg.APPLE_KEY_ID,
      // .env files often hold the key on one line with \n escapes.
      privateKey: cfg.APPLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
      clientId,
    };
  } else if (trio > 0) {
    throw new Error('Invalid configuration: set all of APPLE_TEAM_ID, APPLE_KEY_ID and APPLE_PRIVATE_KEY, or none');
  }
  let stripe: StripeConfig | null = null;
  const stripeSet = [cfg.STRIPE_SECRET_KEY, cfg.STRIPE_WEBHOOK_SECRET, cfg.STRIPE_PRODUCT_ID].filter(Boolean).length;
  if (stripeSet === 3) {
    if (!cfg.WEB_BASE_URL) throw new Error('Invalid configuration: WEB_BASE_URL is needed for card payments');
    stripe = {
      secretKey: cfg.STRIPE_SECRET_KEY,
      webhookSecret: cfg.STRIPE_WEBHOOK_SECRET,
      productId: cfg.STRIPE_PRODUCT_ID,
      automaticTax: cfg.STRIPE_AUTOMATIC_TAX,
    };
  } else if (stripeSet > 0) {
    throw new Error('Invalid configuration: set all of STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET and STRIPE_PRODUCT_ID, or none');
  }
  return { ...cfg, testAccounts, appleAudiences, googleClientIds, appleRevocation, stripe };
}
