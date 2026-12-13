import { describe, expect, it } from 'vitest';
import { strings } from '@/i18n/strings';
import { resolveApiUrl } from '@/lib/apiUrl';
import { ApiError, errorMessage, shouldRetry } from '@/lib/errors';

describe('ApiError', () => {
  it('reads the code from the contract error body', () => {
    const err = ApiError.from({ error: { code: 'review_exists', message: 'exists' } }, { status: 409 });
    expect(err.code).toBe('review_exists');
    expect(err.status).toBe(409);
    expect(errorMessage(err, strings.bg)).toBe(strings.bg.review.exists);
  });

  it('falls back when the body is not a contract error', () => {
    expect(ApiError.from(undefined, { status: 502 }).code).toBe('internal_error');
    expect(ApiError.from('oops', { status: 418 }).code).toBe('unknown_error');
    expect(errorMessage(new Error('x'), strings.en)).toBe(strings.en.errors.generic);
    expect(errorMessage(ApiError.network(), strings.en)).toBe(strings.en.errors.network);
  });

  it('retries only failures that might pass next time', () => {
    expect(shouldRetry(0, ApiError.network())).toBe(true);
    expect(shouldRetry(0, new ApiError(503, 'internal_error', ''))).toBe(true);
    expect(shouldRetry(0, new ApiError(404, 'not_found', ''))).toBe(false);
    expect(shouldRetry(2, ApiError.network())).toBe(false);
  });
});

describe('resolveApiUrl', () => {
  it('prefers the env variable, then the Metro host, then localhost', () => {
    expect(resolveApiUrl('https://api.mestni.bg/', '192.168.1.5:8081', false)).toBe('https://api.mestni.bg');
    expect(resolveApiUrl(undefined, '192.168.1.5:8081', true)).toBe('http://192.168.1.5:3000');
    expect(resolveApiUrl('', null, true)).toBe('http://localhost:3000');
  });

  it('refuses to guess in a release build', () => {
    expect(() => resolveApiUrl(undefined, null, false)).toThrow(/EXPO_PUBLIC_API_URL/);
  });
});
