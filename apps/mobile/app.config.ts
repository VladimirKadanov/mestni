import type { ConfigContext, ExpoConfig } from 'expo/config';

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
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const androidKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY?.trim() || undefined;
  const iosKey = process.env.GOOGLE_MAPS_IOS_API_KEY?.trim() || undefined;

  return {
    ...config,
    name: config.name ?? 'Местни',
    slug: config.slug ?? 'mestni',
    plugins: [
      ...(config.plugins ?? []),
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
    },
  };
};
