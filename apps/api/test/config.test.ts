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

  it('parses sign-in provider settings', () => {
    const cfg = loadConfig({ ...base, APPLE_AUDIENCES: 'bg.mestni.app, bg.mestni.web', GOOGLE_CLIENT_IDS: '' });
    expect(cfg.appleAudiences).toEqual(['bg.mestni.app', 'bg.mestni.web']);
    expect(cfg.googleClientIds).toEqual([]);
    expect(cfg.appleRevocation).toBeNull();

    const apple = { APPLE_TEAM_ID: 'T', APPLE_KEY_ID: 'K', APPLE_PRIVATE_KEY: '-----BEGIN-----\\nabc\\n-----END-----' };
    const withKey = loadConfig({ ...base, APPLE_AUDIENCES: 'bg.mestni.app', ...apple });
    expect(withKey.appleRevocation).toEqual({
      teamId: 'T',
      keyId: 'K',
      privateKey: '-----BEGIN-----\nabc\n-----END-----',
      clientId: 'bg.mestni.app',
    });
    expect(loadConfig({ ...base, ...apple, APPLE_CLIENT_ID: 'other.id' }).appleRevocation?.clientId).toBe('other.id');
    expect(() => loadConfig({ ...base, ...apple })).toThrow(/APPLE_CLIENT_ID/);
    expect(() => loadConfig({ ...base, APPLE_TEAM_ID: 'T' })).toThrow(/APPLE_TEAM_ID/);
  });
});
