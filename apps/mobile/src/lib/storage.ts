import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Small values kept on the device. The session token must be in the
 * Keychain / Keystore; the two preferences ride along so the app needs no
 * second storage library. Reads are synchronous so the first frame already
 * has the right language and session.
 *
 * The web build (a preview for reviewing screens, not a product) has no
 * SecureStore, so it falls back to localStorage.
 */
const web = Platform.OS === 'web';
const KEYS = {
  token: 'mestni.session',
  locale: 'mestni.locale',
  city: 'mestni.city',
  recentSearches: 'mestni.recent',
} as const;

type Key = keyof typeof KEYS;

export function readValue(key: Key): string | null {
  try {
    if (web) return globalThis.localStorage?.getItem(KEYS[key]) ?? null;
    return SecureStore.getItem(KEYS[key]);
  } catch {
    return null;
  }
}

export async function writeValue(key: Key, value: string | null): Promise<void> {
  try {
    if (web) {
      if (value == null) globalThis.localStorage?.removeItem(KEYS[key]);
      else globalThis.localStorage?.setItem(KEYS[key], value);
      return;
    }
    if (value == null) await SecureStore.deleteItemAsync(KEYS[key]);
    else await SecureStore.setItemAsync(KEYS[key], value);
  } catch {
    // Storage can fail on a locked device; the app still works for this run.
  }
}
