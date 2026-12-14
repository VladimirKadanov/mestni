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

  return {
    ...config,
    name: config.name ?? 'Местни',
    slug: config.slug ?? 'mestni',
    icon: brand.icon,
    ios: { ...config.ios, icon: brand.ios.icon },
    android: { ...config.android, adaptiveIcon: brand.adaptiveIcon },
    web: { ...config.web, favicon: brand.favicon },
    plugins: [
      ...(config.plugins ?? []),
      ['expo-splash-screen', brand.splash],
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
