import 'server-only';

const trimmed = (v: string | undefined, fallback: string) => (v?.trim() || fallback).replace(/\/+$/, '');

/** Read at run time, so one Docker image works on every server. */
export const apiUrl = (): string => trimmed(process.env.API_URL, 'http://localhost:3000');
export const siteUrl = (): string => trimmed(process.env.SITE_URL, 'http://localhost:3001');

/** Client ids for the website, both public. Empty: that button isn't shown. Set-up: docs/web.md. */
export const socialClientId = (provider: 'google' | 'apple'): string =>
  (provider === 'google' ? process.env.GOOGLE_WEB_CLIENT_ID : process.env.APPLE_WEB_CLIENT_ID)?.trim() ?? '';
