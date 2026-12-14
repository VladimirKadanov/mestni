import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { canShowMap, mapProviderFor } from './maps';

interface GoogleMapsExtra {
  android?: boolean;
  ios?: boolean;
}

const extra = (Constants.expoConfig?.extra ?? {}) as { googleMaps?: GoogleMapsExtra };
/** Expo Go ships its own Google Maps key, so the map works there without ours. */
const inExpoGo = isRunningInExpoGo();

/** The provider this platform uses (see MAP_PROVIDERS), or null on the web. */
export const mapProvider = mapProviderFor(Platform.OS);

/** False on the web, and on Android builds made without a Google Maps key. */
export const mapAvailable = canShowMap(Platform.OS, {
  googleAndroid: inExpoGo || extra.googleMaps?.android === true,
  googleIos: extra.googleMaps?.ios === true,
});
