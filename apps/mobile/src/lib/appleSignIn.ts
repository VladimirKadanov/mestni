import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { appleFullName, bytesToHex, SocialSignInError } from './socialAuth';

/** Sign in with Apple exists on iPhone only, and only on systems that support it. */
export async function appleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  return AppleAuthentication.isAvailableAsync().catch(() => false);
}

export interface AppleSignInResult {
  identityToken: string;
  /** The raw nonce; Apple got its SHA-256. */
  nonce: string;
  authorizationCode?: string;
  fullName?: string;
}

/**
 * Show Apple's sheet and return what POST /v1/auth/apple needs, or null when
 * the person cancelled. A fresh random nonce each time: Apple gets its
 * SHA-256 (lowercase hex) and puts it in the token, our API gets the raw
 * value and compares.
 */
export async function signInWithApple(): Promise<AppleSignInResult | null> {
  const nonce = bytesToHex(Crypto.getRandomBytes(32));
  const hashed = (
    await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce, {
      encoding: Crypto.CryptoEncoding.HEX,
    })
  ).toLowerCase();
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashed,
    });
  } catch (err) {
    if ((err as { code?: unknown } | null)?.code === 'ERR_REQUEST_CANCELED') return null;
    throw new SocialSignInError('failed', err instanceof Error ? err.message : String(err));
  }
  if (!credential.identityToken) throw new SocialSignInError('failed', 'no identity token');
  // Apple shares the name only on the first authorisation.
  const fullName = appleFullName(credential.fullName)?.slice(0, 200);
  return {
    identityToken: credential.identityToken,
    nonce,
    ...(credential.authorizationCode ? { authorizationCode: credential.authorizationCode } : {}),
    ...(fullName ? { fullName } : {}),
  };
}
