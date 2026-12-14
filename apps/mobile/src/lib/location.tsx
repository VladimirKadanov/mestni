import * as Location from 'expo-location';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import type { LatLng } from './geo';

/**
 * Where the person is, asked for only when they tap "Near me" or "Show where
 * I am". Foreground ("while using the app") permission only; Near me and the
 * map share one provider so the second tap does not ask again.
 */
export type LocationStatus =
  | 'idle'
  | 'locating'
  | 'ok'
  /** Said no, and the system will show the prompt again. */
  | 'denied'
  /** Said no for good (or the browser blocks it): only settings can change it. */
  | 'blocked'
  | 'servicesOff'
  | 'timeout'
  | 'unavailable';

interface LocationState {
  status: LocationStatus;
  coords: LatLng | null;
}

interface LocationContextValue extends LocationState {
  /** Ask for permission if needed, then find the person. Resolves with the coordinates or null. */
  locate: () => Promise<LatLng | null>;
  /**
   * Find the person only if permission was already given (no prompt).
   * The map uses it to start at the person instead of the city centre.
   */
  locateIfAllowed: () => Promise<LatLng | null>;
}

const LocationContext = createContext<LocationContextValue | null>(null);

const TIMEOUT_MS = 12_000;
/** A fix this recent is good enough for "near me" and saves a GPS wait. */
const LAST_KNOWN_MAX_AGE_MS = 2 * 60_000;

class LocateTimeout extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new LocateTimeout()), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

async function readPosition(): Promise<LatLng> {
  const last = await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS, requiredAccuracy: 500 }).catch(
    () => null,
  );
  const pos =
    last ??
    (await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), TIMEOUT_MS));
  return { lat: pos.coords.latitude, lng: pos.coords.longitude };
}

/** Browsers report a refused or timed-out position as an error with a numeric code. */
function webErrorStatus(err: unknown): LocationStatus | null {
  const code = (err as { code?: unknown } | null)?.code;
  if (code === 1) return 'blocked';
  if (code === 3) return 'timeout';
  return null;
}

export function LocationProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LocationState>({ status: 'idle', coords: null });
  const inFlight = useRef<Promise<LatLng | null> | null>(null);

  const run = useCallback(async (ask: boolean): Promise<LatLng | null> => {
    const finish = (status: LocationStatus, coords: LatLng | null = null) => {
      // Keep the last known position when a later attempt fails.
      setState((prev) => ({ status, coords: coords ?? prev.coords }));
      return coords;
    };
    try {
      let perm = await Location.getForegroundPermissionsAsync().catch(() => null);
      if (!perm?.granted) {
        if (!ask) return null;
        if (perm && !perm.canAskAgain) return finish('blocked');
        setState((prev) => ({ ...prev, status: 'locating' }));
        perm = await Location.requestForegroundPermissionsAsync();
        if (!perm.granted) {
          // The browser never asks twice, so a "no" there is final.
          return finish(Platform.OS === 'web' || !perm.canAskAgain ? 'blocked' : 'denied');
        }
      }
      setState((prev) => ({ ...prev, status: 'locating' }));
      const servicesOn = await Location.hasServicesEnabledAsync().catch(() => true);
      if (!servicesOn) return finish(Platform.OS === 'web' ? 'unavailable' : 'servicesOff');
      const coords = await readPosition();
      return finish('ok', coords);
    } catch (err) {
      if (err instanceof LocateTimeout) return finish('timeout');
      const web = Platform.OS === 'web' ? webErrorStatus(err) : null;
      if (web) return finish(web);
      // Android reports switched-off location as an error from getCurrentPosition.
      const servicesOn = await Location.hasServicesEnabledAsync().catch(() => true);
      return finish(servicesOn ? 'unavailable' : 'servicesOff');
    }
  }, []);

  const locate = useCallback(() => {
    inFlight.current ??= run(true).finally(() => {
      inFlight.current = null;
    });
    return inFlight.current;
  }, [run]);

  const locateIfAllowed = useCallback(() => run(false), [run]);

  const value = useMemo(() => ({ ...state, locate, locateIfAllowed }), [state, locate, locateIfAllowed]);
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocation(): LocationContextValue {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useLocation must be used inside <LocationProvider>');
  return ctx;
}

export type LocationProblem = 'denied' | 'blocked' | 'servicesOff' | 'timeout' | 'unavailable';

/** Statuses that need the explanation card. */
export function isLocationProblem(status: LocationStatus): status is LocationProblem {
  return status === 'denied' || status === 'blocked' || status === 'servicesOff' || status === 'timeout' || status === 'unavailable';
}
