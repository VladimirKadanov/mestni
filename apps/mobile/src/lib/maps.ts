/**
 * Map decisions in one place: which provider each platform uses, how a
 * marker looks, and how to open a venue in the system maps app.
 * Plain TypeScript (no React Native) so it is unit-tested in Node.
 */
import { formatScore, palette, scoreBand, scoreColors, type ScoreBand } from '@mestni/ui/src/theme/tokens';
import type { LatLng } from './geo';

export type MapPlatform = 'ios' | 'android' | 'web' | (string & {});
export type MapProvider = 'apple' | 'google';

/**
 * Product decision: Apple Maps on iPhone, Google Maps on Android.
 *
 * To move iPhone to Google Maps: set `ios: 'google'` here, and give the
 * react-native-maps plugin an `iosGoogleMapsApiKey` in app.config.ts
 * (see the README). Nothing else in the app needs to change.
 */
export const MAP_PROVIDERS: Record<'ios' | 'android', MapProvider> = {
  ios: 'apple',
  android: 'google',
};

export function mapProviderFor(platform: MapPlatform): MapProvider | null {
  if (platform === 'ios') return MAP_PROVIDERS.ios;
  if (platform === 'android') return MAP_PROVIDERS.android;
  return null;
}

/**
 * Google Maps refuses to start without an API key (the Android app would
 * crash), so the map screen shows a list instead when the build has none.
 */
export function canShowMap(platform: MapPlatform, keys: { googleIos: boolean; googleAndroid: boolean }): boolean {
  const provider = mapProviderFor(platform);
  if (!provider) return false;
  if (provider === 'apple') return true;
  return platform === 'ios' ? keys.googleIos : keys.googleAndroid;
}

/** At most this many markers at once (the API's limit with `bbox`); past it the map asks to zoom in. */
export const MAP_MARKER_LIMIT = 200;

export interface MarkerLook {
  band: ScoreBand;
  label: string;
  background: string;
  text: string;
  border: string;
}

/**
 * A marker shows the score with two decimals in its band colour, like the
 * score tile. Venues the server hasn't scored yet get a plain white marker
 * with a dot, never a number.
 */
export function markerLook(score: number | null | undefined, locale: string): MarkerLook {
  const band = scoreBand(score);
  if (band === 'unrated') {
    return { band, label: '•', background: palette.white, text: palette.ink2, border: palette.dashed };
  }
  const c = scoreColors[band];
  return {
    band,
    label: formatScore(score, locale),
    background: c.background,
    text: c.text,
    // Sand on a map needs an edge to stand out; the others are strong enough.
    border: band === 'standard' ? palette.ink3 : palette.white,
  };
}

export type MapsLinkMode = 'show' | 'directions';

/**
 * The system maps app for a venue: Apple Maps on iPhone, the `geo:` intent
 * on Android (opens Google Maps or the person's chosen maps app), Google Maps
 * in the browser on the web. Directions use each app's route URL.
 */
export function mapsUrl(platform: MapPlatform, at: LatLng, name: string, mode: MapsLinkMode): string {
  const ll = `${at.lat},${at.lng}`;
  // Parentheses delimit the label in geo: links, so encode them too.
  const q = encodeURIComponent(name).replace(/[()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  if (platform === 'ios') {
    return mode === 'directions'
      ? `https://maps.apple.com/?daddr=${ll}&q=${q}`
      : `https://maps.apple.com/?ll=${ll}&q=${q}`;
  }
  if (platform === 'android' && mode === 'show') {
    return `geo:${ll}?q=${ll}(${q})`;
  }
  return mode === 'directions'
    ? `https://www.google.com/maps/dir/?api=1&destination=${ll}`
    : `https://www.google.com/maps/search/?api=1&query=${ll}`;
}

/** Used when the `geo:` intent finds no app to handle it. */
export function mapsWebUrl(at: LatLng, mode: MapsLinkMode): string {
  return mapsUrl('web', at, '', mode);
}
