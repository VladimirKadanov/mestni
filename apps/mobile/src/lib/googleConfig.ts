/**
 * Google sign-in settings the build wrote into `extra.googleSignIn`
 * (app.config.ts, from EXPO_PUBLIC_GOOGLE_* at build time). Plain TypeScript.
 */
export interface GoogleSignInConfig {
  /** OAuth client of type "Web application": the audience of the ID token our API checks. */
  webClientId: string | null;
  /** OAuth client of type "iOS" (bundle id bg.mestni.app); set only when its URL scheme is in the build. */
  iosClientId: string | null;
}

/** Read `extra.googleSignIn`, tolerating builds made before it existed. */
export function readGoogleConfig(extra: unknown): GoogleSignInConfig {
  const g = (extra as { googleSignIn?: Partial<Record<keyof GoogleSignInConfig, unknown>> } | null | undefined)
    ?.googleSignIn;
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  return { webClientId: str(g?.webClientId), iosClientId: str(g?.iosClientId) };
}

/**
 * Whether this build has what "Continue with Google" needs on a platform:
 * Android the web client id, iPhone the web and iOS client ids. Never on the web.
 */
export function googleConfigured(config: GoogleSignInConfig, os: string): boolean {
  if (!config.webClientId) return false;
  if (os === 'android') return true;
  if (os === 'ios') return config.iosClientId != null;
  return false;
}
