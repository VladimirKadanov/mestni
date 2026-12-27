import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Mestni's Google sign-in clients (Google Cloud project "mestni", owned by the
 * company account). OAuth client ids are public values, not secrets. Set
 * EXPO_PUBLIC_GOOGLE_*_CLIENT_ID to use other ones; set to empty for none.
 */
const GOOGLE_WEB_CLIENT_ID = '874990272220-q6d5vs0riha3c55ce258rfenokquve07.apps.googleusercontent.com';
const GOOGLE_IOS_CLIENT_ID = '874990272220-s3me6po1h2fk9s24kpgfid1buao8fsib.apps.googleusercontent.com';

/**
 * The iOS URL scheme Google sign-in returns to: the iOS client id reversed,
 * "123-abc.apps.googleusercontent.com" → "com.googleusercontent.apps.123-abc".
 * Null when the id doesn't look like a Google iOS client id.
 */
export function googleIosUrlScheme(iosClientId: string | null | undefined): string | null {
  const suffix = '.apps.googleusercontent.com';
  const value = iosClientId?.trim();
  if (!value?.endsWith(suffix)) return null;
  const id = value.slice(0, -suffix.length);
  return /^[\w-]+$/.test(id) ? `com.googleusercontent.apps.${id}` : null;
}

/**
 * app.json holds the static config; this adds what comes from the
 * environment. app.json cannot read environment variables.
 *
 * GOOGLE_MAPS_ANDROID_API_KEY: Google Maps SDK for Android key (see the
 * README). Without it the build still succeeds and the Map tab on Android
 * shows the venues as a list instead of a map (Google Maps would crash
 * without a key). iPhone uses Apple Maps and needs no key.
 *
 * GOOGLE_MAPS_IOS_API_KEY: only if iPhone is ever switched to Google Maps
 * (MAP_PROVIDERS in src/lib/maps.ts).
 *
 * EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID, EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: Google
 * sign-in (see the README), default to the ids above. Without the web client id there is no Google
 * button; iPhone also needs the iOS client id, from which the URL scheme for
 * the @react-native-google-signin config plugin is derived. Without it the
 * plugin is left out and the build works as before.
 *
 * Sign in with Apple is always on (ios.usesAppleSignIn and its plugin); the
 * button shows only when the API reports Apple as configured.
 */
/**
 * App icon and splash. Each variant's files live in assets/brand/<variant>/
 * and are drawn by scripts/brand-assets.mjs (see the README). To switch the
 * branding, change BRAND to another key; nothing else needs to change.
 */
// Icon background per variant. Keep in sync with `bg` in scripts/brand-assets.mjs.
const BRAND_COLORS = {
  paprika: '#B23A1E',
  linen: '#FAF5EE',
  pine: '#2E5B4B',
} as const;
type BrandVariant = keyof typeof BRAND_COLORS;
const BRAND: BrandVariant = 'paprika';

function brandAssets(variant: BrandVariant) {
  const dir = `./assets/brand/${variant}`;
  const background = BRAND_COLORS[variant];
  return {
    icon: `${dir}/icon.png`,
    ios: {
      icon: { light: `${dir}/icon.png`, dark: `${dir}/icon-dark.png`, tinted: `${dir}/icon-tinted.png` },
    },
    adaptiveIcon: {
      backgroundColor: background,
      foregroundImage: `${dir}/adaptive-foreground.png`,
      monochromeImage: `${dir}/adaptive-monochrome.png`,
    },
    splash: { image: `${dir}/splash.png`, imageWidth: 200, backgroundColor: background },
    favicon: `${dir}/favicon.png`,
  };
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const androidKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY?.trim() || undefined;
  const iosKey = process.env.GOOGLE_MAPS_IOS_API_KEY?.trim() || undefined;

  const brand = brandAssets(BRAND);
  const googleWebClientId = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? GOOGLE_WEB_CLIENT_ID).trim() || null;
  const googleIosClientId = (process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? GOOGLE_IOS_CLIENT_ID).trim() || null;
  const googleIosScheme = googleIosUrlScheme(googleIosClientId);

  return {
    ...config,
    name: config.name ?? 'Местни',
    slug: config.slug ?? 'mestni',
    icon: brand.icon,
    ios: { ...config.ios, icon: brand.ios.icon, usesAppleSignIn: true },
    android: { ...config.android, adaptiveIcon: brand.adaptiveIcon },
    web: { ...config.web, favicon: brand.favicon },
    plugins: [
      ...(config.plugins ?? []),
      ['expo-splash-screen', brand.splash],
      'expo-apple-authentication',
      ...(googleIosScheme
        ? [['@react-native-google-signin/google-signin', { iosUrlScheme: googleIosScheme }] as [string, unknown]]
        : []),
      [
        'react-native-maps',
        {
          ...(androidKey ? { androidGoogleMapsApiKey: androidKey } : {}),
          ...(iosKey ? { iosGoogleMapsApiKey: iosKey } : {}),
        },
      ],
    ],
    extra: {
      ...config.extra,
      // Read by src/lib/mapConfig.ts. Only whether a key exists, never the key.
      googleMaps: { android: Boolean(androidKey), ios: Boolean(iosKey) },
      // Read by src/lib/googleSignIn.ts. OAuth client ids are public values.
      // The iOS id only when the URL scheme could be derived (the plugin is in then).
      googleSignIn: {
        ...(googleWebClientId ? { webClientId: googleWebClientId } : {}),
        ...(googleIosScheme && googleIosClientId ? { iosClientId: googleIosClientId } : {}),
      },
    },
  };
};
