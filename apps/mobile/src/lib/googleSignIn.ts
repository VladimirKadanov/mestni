import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import { createElement } from 'react';
import { Platform } from 'react-native';
import { googleConfigured, readGoogleConfig } from './googleConfig';
import { SocialSignInError } from './socialAuth';

/**
 * Native Google sign-in (@react-native-google-signin/google-signin, free
 * "original" API) for iPhone and Android development and release builds.
 *
 * The package's native module is looked up when its JS is first evaluated
 * and throws if it is missing (Expo Go, or a build made before the package
 * was added), so it is required lazily and only when this build is
 * configured for Google. The web uses googleSignIn.web.ts.
 */
type GoogleModule = typeof import('@react-native-google-signin/google-signin');

const config = readGoogleConfig(Constants.expoConfig?.extra);
let loaded: GoogleModule | null | undefined;
let configuredOnce = false;

function load(): GoogleModule | null {
  if (loaded !== undefined) return loaded;
  loaded = null;
  if (isRunningInExpoGo() || !googleConfigured(config, Platform.OS)) return loaded;
  try {
    loaded = require('@react-native-google-signin/google-signin') as GoogleModule;
  } catch {
    loaded = null;
  }
  return loaded;
}

/** True when this build can show "Continue with Google" (config present and native module there). */
export function googleSignInAvailable(): boolean {
  return load() != null;
}

/**
 * Google's own sign-in button (the SDK's, so it follows Google's branding
 * rules and is localized by the system), full width. Null when unavailable.
 */
export function GoogleButton({ onPress, disabled }: { onPress: () => void; disabled?: boolean }) {
  const mod = load();
  if (!mod) return null;
  const { GoogleSigninButton } = mod;
  return createElement(GoogleSigninButton, {
    size: GoogleSigninButton.Size.Wide,
    color: 'light',
    disabled,
    onPress,
    style: { width: '100%', height: 48 },
  });
}

/**
 * Show Google's account picker and return an ID token for our API, or null
 * when the person cancelled. Throws SocialSignInError otherwise.
 */
export async function signInWithGoogle(): Promise<{ idToken: string } | null> {
  const mod = load();
  if (!mod) throw new SocialSignInError('failed', 'google sign-in not available');
  const { GoogleSignin, isErrorWithCode, statusCodes } = mod;
  if (!configuredOnce) {
    GoogleSignin.configure({
      webClientId: config.webClientId ?? undefined,
      ...(Platform.OS === 'ios' && config.iosClientId ? { iosClientId: config.iosClientId } : {}),
    });
    configuredOnce = true;
  }
  try {
    if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const res = await GoogleSignin.signIn();
    if (res.type !== 'success') return null;
    const idToken = res.data.idToken;
    if (!idToken) throw new SocialSignInError('failed', 'no id token');
    return { idToken };
  } catch (err) {
    if (err instanceof SocialSignInError) throw err;
    if (isErrorWithCode(err)) {
      if (err.code === statusCodes.SIGN_IN_CANCELLED || err.code === statusCodes.IN_PROGRESS) return null;
      if (err.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) throw new SocialSignInError('playServices');
    }
    throw new SocialSignInError('failed', err instanceof Error ? err.message : String(err));
  } finally {
    // We keep our own session, not Google's: the next sign-in shows the account picker again.
    void GoogleSignin.signOut().catch(() => {});
  }
}
