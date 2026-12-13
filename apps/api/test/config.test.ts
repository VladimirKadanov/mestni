import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

const base = { DATABASE_URL: 'postgres://x', AUTH_CODE_SECRET: 'a-long-enough-secret' };

describe('config', () => {
  it('refuses console email in production', () => {
    expect(() => loadConfig({ ...base, NODE_ENV: 'production' })).toThrow(/EMAIL_TRANSPORT=console/);
    expect(() =>
      loadConfig({ ...base, NODE_ENV: 'production', EMAIL_TRANSPORT: 'smtp', SMTP_URL: 'smtp://mail:25' }),
    ).not.toThrow();
  });

  it('parses test accounts', () => {
    const cfg = loadConfig({ ...base, AUTH_TEST_ACCOUNTS: 'Review@Mestni.app:123456' });
    expect(cfg.testAccounts.get('review@mestni.app')).toBe('123456');
    expect(() => loadConfig({ ...base, AUTH_TEST_ACCOUNTS: 'x@y.z:12' })).toThrow();
  });
});
