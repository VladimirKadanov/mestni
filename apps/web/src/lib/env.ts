import 'server-only';

const trimmed = (v: string | undefined, fallback: string) => (v?.trim() || fallback).replace(/\/+$/, '');

/** Read at run time, so one Docker image works on every server. */
export const apiUrl = (): string => trimmed(process.env.API_URL, 'http://localhost:3000');
export const siteUrl = (): string => trimmed(process.env.SITE_URL, 'http://localhost:3001');
