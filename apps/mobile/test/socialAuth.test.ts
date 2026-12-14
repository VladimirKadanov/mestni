import { describe, expect, it } from 'vitest';
import { googleIosUrlScheme } from '../app.config';
import { strings } from '@/i18n/strings';
import { ApiError } from '@/lib/errors';
import { googleConfigured, readGoogleConfig } from '@/lib/googleConfig';
import {
  SocialSignInError,
  appleFullName,
  bytesToHex,
  signInMethodsLabel,
  socialSignInErrorMessage,
} from '@/lib/socialAuth';

describe('bytesToHex', () => {
  it('writes two lowercase digits per byte', () => {
    expect(bytesToHex(new Uint8Array([0, 1, 15, 16, 171, 255]))).toBe('00010f10abff');
    expect(bytesToHex(new Uint8Array(32))).toHaveLength(64);
  });

  it('writes a SHA-256 digest the way Apple expects the nonce (lowercase hex)', () => {
    // SHA-256("abc"), FIPS 180-2 test vector.
    const hex = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
    const bytes = new Uint8Array(hex.match(/../g)!.map((h) => parseInt(h, 16)));
    expect(bytesToHex(bytes)).toBe(hex);
  });
});

describe('appleFullName', () => {
  it('joins given and family name with a space', () => {
    expect(appleFullName({ givenName: 'Мария', familyName: 'Иванова' })).toBe('Мария Иванова');
    expect(appleFullName({ givenName: ' Ivan ', familyName: null })).toBe('Ivan');
  });

  it('is null when Apple shared no name', () => {
    expect(appleFullName(null)).toBeNull();
    expect(appleFullName({ givenName: null, familyName: '' })).toBeNull();
  });
});

describe('socialSignInErrorMessage', () => {
  const t = strings.bg;
  it('names each server code', () => {
    expect(socialSignInErrorMessage(new ApiError(401, 'invalid_token', ''), t)).toBe(t.socialAuth.invalidToken);
    expect(socialSignInErrorMessage(new ApiError(422, 'email_required', ''), t)).toBe(t.socialAuth.emailRequired);
    expect(socialSignInErrorMessage(new ApiError(503, 'sign_in_unavailable', ''), t)).toBe(t.socialAuth.unavailable);
    expect(socialSignInErrorMessage(new ApiError(429, 'rate_limited', ''), t)).toBe(t.errors.rateLimited);
    expect(socialSignInErrorMessage(ApiError.network(), t)).toBe(t.errors.network);
  });

  it('explains failures on the phone', () => {
    expect(socialSignInErrorMessage(new SocialSignInError('playServices'), t)).toBe(t.socialAuth.playServices);
    expect(socialSignInErrorMessage(new SocialSignInError('failed'), t)).toBe(t.socialAuth.failed);
    expect(socialSignInErrorMessage(new Error('x'), t)).toBe(t.socialAuth.failed);
  });
});

describe('signInMethodsLabel', () => {
  it('lists the linked methods, email first', () => {
    expect(signInMethodsLabel(['google', 'email', 'apple'], strings.bg)).toBe('имейл, Apple, Google');
    expect(signInMethodsLabel(['email'], strings.en)).toBe('email');
  });
});

describe('Google config', () => {
  it('derives the reversed iOS client id URL scheme', () => {
    expect(googleIosUrlScheme('123-abc.apps.googleusercontent.com')).toBe('com.googleusercontent.apps.123-abc');
    expect(googleIosUrlScheme(' 123-abc.apps.googleusercontent.com ')).toBe('com.googleusercontent.apps.123-abc');
    expect(googleIosUrlScheme('not-a-client-id')).toBeNull();
    expect(googleIosUrlScheme('.apps.googleusercontent.com')).toBeNull();
    expect(googleIosUrlScheme(undefined)).toBeNull();
  });

  it('shows Google only where the build has what it needs', () => {
    const none = readGoogleConfig({});
    const android = readGoogleConfig({ googleSignIn: { webClientId: 'w' } });
    const both = readGoogleConfig({ googleSignIn: { webClientId: 'w', iosClientId: 'i' } });
    expect(googleConfigured(none, 'android')).toBe(false);
    expect(googleConfigured(android, 'android')).toBe(true);
    expect(googleConfigured(android, 'ios')).toBe(false);
    expect(googleConfigured(both, 'ios')).toBe(true);
    expect(googleConfigured(both, 'web')).toBe(false);
    expect(readGoogleConfig(undefined)).toEqual({ webClientId: null, iosClientId: null });
    expect(readGoogleConfig({ googleSignIn: { webClientId: ' ', iosClientId: 3 } })).toEqual({
      webClientId: null,
      iosClientId: null,
    });
  });
});
