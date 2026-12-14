import { useI18n } from '@/i18n/I18nProvider';
import { MapListFallback } from './MapListFallback';
import type { VenueMapProps } from './types';

/**
 * react-native-maps does not run in the browser, so the web preview shows
 * the venues the map would show, as a list. This file is picked over
 * VenueMap.tsx for web bundles, so the native map is never imported there.
 */
export function VenueMap(props: VenueMapProps) {
  const { t } = useI18n();
  return <MapListFallback {...props} note={t.map.webNote} />;
}
